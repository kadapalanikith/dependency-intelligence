import { ConflictException, Inject, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import argon2 from 'argon2';
import { randomUUID } from 'node:crypto';
import { randomToken, sha256 } from '@di/engine';
import type { AuthTokensDto, UserDto } from '@di/shared-types';
import type { LoginInput, RegisterInput } from '@di/validation';
import { API_ENV, type ApiEnv } from '../../config/env.js';
import { PRISMA, type Db } from '../../common/infra.module.js';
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
