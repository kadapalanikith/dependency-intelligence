import { BadRequestException, ConflictException, Inject, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import argon2 from 'argon2';
import { randomUUID } from 'node:crypto';
import { randomToken, sha256 } from '@di/engine';
import type { AuthTokensDto, UserDto } from '@di/shared-types';
import type { LoginInput, RegisterInput } from '@di/validation';
import { API_ENV, type ApiEnv } from '../../config/env.js';
import { PRISMA, QueueService, type Db } from '../../common/infra.module.js';
import { TokenService } from '../../common/security.js';

/** OWASP recommended argon2id parameters (m=19 MiB, t=2, p=1). */
const ARGON_OPTS = { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;

export interface IssuedSession {
  tokens: AuthTokensDto;
  refreshToken: string;
  refreshExpiresAt: Date;
}

export const toUserDto = (u: { id: string; email: string; name: string; emailVerifiedAt: Date | null; createdAt: Date }): UserDto => ({
  id: u.id,
  email: u.email,
  name: u.name,
  emailVerified: !!u.emailVerifiedAt,
  createdAt: u.createdAt.toISOString(),
});

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  /** Hash of a random password, verified against when the user does not exist (timing equalisation). */
  private dummyHash: Promise<string>;

  constructor(
    @Inject(PRISMA) private readonly prisma: Db,
    @Inject(API_ENV) private readonly env: ApiEnv,
    private readonly tokens: TokenService,
    private readonly queues: QueueService,
  ) {
    this.dummyHash = argon2.hash(randomToken(), ARGON_OPTS);
  }

  hashPassword(password: string) {
    return argon2.hash(password, ARGON_OPTS);
  }

  async register(input: RegisterInput, meta: { userAgent?: string; ip?: string }): Promise<IssuedSession> {
    const existing = await this.prisma.user.findUnique({ where: { email: input.email }, select: { id: true } });
    if (existing) throw new ConflictException('An account with this email already exists');
    const user = await this.prisma.user.create({
      data: { email: input.email, name: input.name, passwordHash: await this.hashPassword(input.password) },
    });
    // Registration must not fail because email is down; the dashboard offers to resend.
    await this.sendVerification(user.id).catch((e: unknown) => this.logger.error(e, 'Could not queue verification email'));
    return this.issue(user, randomUUID(), meta);
  }

  async login(input: LoginInput, meta: { userAgent?: string; ip?: string }): Promise<IssuedSession> {
    const user = await this.prisma.user.findUnique({ where: { email: input.email } });
    const ok = user
      ? await argon2.verify(user.passwordHash, input.password).catch(() => false)
      : await argon2.verify(await this.dummyHash, input.password).then(() => false, () => false);
    if (!user || !ok) throw new UnauthorizedException('Invalid email or password');
    if (argon2.needsRehash(user.passwordHash, ARGON_OPTS)) {
      await this.prisma.user.update({ where: { id: user.id }, data: { passwordHash: await this.hashPassword(input.password) } });
    }
    return this.issue(user, randomUUID(), meta);
  }

  /**
   * Rotate a refresh token. A token that was already rotated or revoked is treated as stolen:
   * the whole family is revoked and the caller must sign in again.
   */
  async refresh(rawToken: string, meta: { userAgent?: string; ip?: string }): Promise<IssuedSession> {
    const record = await this.prisma.refreshToken.findUnique({ where: { tokenHash: sha256(rawToken) }, include: { user: true } });
    if (!record) throw new UnauthorizedException('Invalid refresh token');
    if (record.revokedAt) {
      await this.revokeFamily(record.familyId);
      this.logger.warn({ userId: record.userId, familyId: record.familyId }, 'Refresh token reuse detected; family revoked');
      throw new UnauthorizedException('Refresh token reuse detected');
    }
    if (record.expiresAt <= new Date()) throw new UnauthorizedException('Refresh token expired');

    // Atomic claim: only one concurrent refresh can rotate this token.
    const claimed = await this.prisma.refreshToken.updateMany({
      where: { id: record.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (claimed.count !== 1) {
      await this.revokeFamily(record.familyId);
      throw new UnauthorizedException('Refresh token reuse detected');
    }
    const session = await this.issue(record.user, record.familyId, meta);
    await this.prisma.refreshToken.update({ where: { id: record.id }, data: { replacedById: session.refreshTokenId } });
    return session;
  }

  async logout(rawToken: string | undefined) {
    if (!rawToken) return;
    const record = await this.prisma.refreshToken.findUnique({ where: { tokenHash: sha256(rawToken) } });
    if (record) await this.revokeFamily(record.familyId);
  }

  async revokeFamily(familyId: string) {
    await this.prisma.refreshToken.updateMany({ where: { familyId, revokedAt: null }, data: { revokedAt: new Date() } });
  }

  async revokeAllForUser(userId: string) {
    await this.prisma.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
  }

  async changePassword(userId: string, current: string, next: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!(await argon2.verify(user.passwordHash, current).catch(() => false))) {
      throw new UnauthorizedException('Current password is incorrect');
    }
    await this.prisma.user.update({ where: { id: userId }, data: { passwordHash: await this.hashPassword(next) } });
    await this.revokeAllForUser(userId);
  }

  /**
   * Returns immediately and does the work afterwards, so response time does not reveal whether
   * the account exists.
   */
  requestPasswordReset(email: string): void {
    void this.sendPasswordReset(email).catch((e: unknown) => this.logger.error(e, 'Could not queue password reset email'));
  }

  private async sendPasswordReset(email: string) {
    const user = await this.prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (!user) return;
    const token = await this.createEmailToken(user.id, 'PASSWORD_RESET', 3_600_000);
    if (!token) return;
    await this.queues.email({
      kind: 'transactional',
      to: email,
      subject: 'Reset your Dependency Intelligence password',
      // The token is in the fragment, which browsers never send to servers or in Referer.
      text: `Choose a new password:\n\n${this.env.APP_URL}/reset-password#${token}\n\nThis link works once and expires in one hour. If you did not ask for it, ignore this email; your password is unchanged.`,
    });
  }

  async sendVerification(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (user.emailVerifiedAt) return;
    const token = await this.createEmailToken(userId, 'EMAIL_VERIFICATION', 86_400_000);
    if (!token) return;
    await this.queues.email({
      kind: 'transactional',
      to: user.email,
      subject: 'Confirm your email for Dependency Intelligence',
      text: `Confirm this is your address:\n\n${this.env.APP_URL}/verify-email#${token}\n\nThis link works once and expires in 24 hours. If you did not create an account, ignore this email.`,
    });
  }

  async resetPassword(rawToken: string, password: string) {
    const passwordHash = await this.hashPassword(password);
    await this.prisma.$transaction(async (tx) => {
      const t = await this.claimEmailToken(tx, rawToken, 'PASSWORD_RESET');
      // Receiving the link proves control of the address, so it also confirms the email.
      const user = await tx.user.findUniqueOrThrow({ where: { id: t.userId }, select: { emailVerifiedAt: true } });
      await tx.user.update({ where: { id: t.userId }, data: { passwordHash, emailVerifiedAt: user.emailVerifiedAt ?? new Date() } });
      await tx.emailToken.updateMany({ where: { userId: t.userId, purpose: 'PASSWORD_RESET', usedAt: null }, data: { usedAt: new Date() } });
      await tx.refreshToken.updateMany({ where: { userId: t.userId, revokedAt: null }, data: { revokedAt: new Date() } });
      this.logger.log({ userId: t.userId }, 'Password reset; all sessions revoked');
    });
  }

  async verifyEmail(rawToken: string) {
    await this.prisma.$transaction(async (tx) => {
      const t = await this.claimEmailToken(tx, rawToken, 'EMAIL_VERIFICATION');
      await tx.user.updateMany({ where: { id: t.userId, emailVerifiedAt: null }, data: { emailVerifiedAt: new Date() } });
    });
  }

  /** Null when this account already has three links from the last hour (per-account mail cap). */
  private async createEmailToken(userId: string, purpose: 'EMAIL_VERIFICATION' | 'PASSWORD_RESET', ttlMs: number): Promise<string | null> {
    const recent = await this.prisma.emailToken.count({ where: { userId, purpose, createdAt: { gt: new Date(Date.now() - 3_600_000) } } });
    if (recent >= 3) return null;
    const token = randomToken(32);
    await this.prisma.emailToken.create({ data: { userId, purpose, tokenHash: sha256(token), expiresAt: new Date(Date.now() + ttlMs) } });
    return token;
  }

  /** Atomic: a token can be claimed once, even by concurrent requests. */
  private async claimEmailToken(tx: Pick<Db, 'emailToken'>, rawToken: string, purpose: 'EMAIL_VERIFICATION' | 'PASSWORD_RESET') {
    const tokenHash = sha256(rawToken);
    const claimed = await tx.emailToken.updateMany({ where: { tokenHash, purpose, usedAt: null, expiresAt: { gt: new Date() } }, data: { usedAt: new Date() } });
    if (claimed.count !== 1) throw new BadRequestException('This link is invalid, has expired or was already used');
    return tx.emailToken.findUniqueOrThrow({ where: { tokenHash } });
  }

  private async issue(
    user: { id: string; email: string; name: string; emailVerifiedAt: Date | null; createdAt: Date },
    familyId: string,
    meta: { userAgent?: string; ip?: string },
  ): Promise<IssuedSession & { refreshTokenId: string }> {
    const refreshToken = randomToken(32);
    const refreshExpiresAt = new Date(Date.now() + this.env.REFRESH_TOKEN_TTL_DAYS * 86_400_000);
    const rt = await this.prisma.refreshToken.create({
      data: {
        userId: user.id,
        familyId,
        tokenHash: sha256(refreshToken),
        expiresAt: refreshExpiresAt,
        userAgent: meta.userAgent?.slice(0, 300) ?? null,
        ip: meta.ip ?? null,
      },
    });
    const access = await this.tokens.signAccessToken(user.id);
    return {
      refreshToken,
      refreshExpiresAt,
      refreshTokenId: rt.id,
      tokens: { accessToken: access.token, accessTokenExpiresAt: access.expiresAt.toISOString(), user: toUserDto(user) },
    };
  }
}
