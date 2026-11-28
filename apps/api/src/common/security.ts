import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { createPublicKey, createPrivateKey, type KeyObject } from 'node:crypto';
import { jwtVerify, SignJWT } from 'jose';
import { hasRole, type Role } from '@di/shared-types';
import { API_ENV, type ApiEnv } from '../config/env.js';
import { IS_PUBLIC, REQUIRED_ROLE, type AppRequest } from './http.js';
import { PRISMA, type Db } from './infra.module.js';

/** Issues and verifies EdDSA (Ed25519) access tokens. */
@Injectable()
export class TokenService {
  private readonly privateKey: KeyObject;
  private readonly publicKey: KeyObject;

  constructor(@Inject(API_ENV) private readonly env: ApiEnv) {
    this.privateKey = createPrivateKey(env.JWT_PRIVATE_KEY);
    this.publicKey = createPublicKey(env.JWT_PUBLIC_KEY);
    if (this.privateKey.asymmetricKeyType !== 'ed25519') throw new Error('JWT_PRIVATE_KEY must be an Ed25519 key');
  }

  async signAccessToken(userId: string): Promise<{ token: string; expiresAt: Date }> {
    const expiresAt = new Date(Date.now() + this.env.ACCESS_TOKEN_TTL_SECONDS * 1000);
    const token = await new SignJWT({})
      .setProtectedHeader({ alg: 'EdDSA', typ: 'at+jwt' })
      .setSubject(userId)
      .setIssuer(this.env.JWT_ISSUER)
      .setAudience(this.env.JWT_AUDIENCE)
      .setIssuedAt()
      .setExpirationTime(Math.floor(expiresAt.getTime() / 1000))
      .sign(this.privateKey);
    return { token, expiresAt };
  }

  async verifyAccessToken(token: string): Promise<{ userId: string }> {
    const { payload } = await jwtVerify(token, this.publicKey, {
      algorithms: ['EdDSA'],
      issuer: this.env.JWT_ISSUER,
      audience: this.env.JWT_AUDIENCE,
      typ: 'at+jwt',
      clockTolerance: 5,
    });
    if (!payload.sub) throw new Error('missing sub');
    return { userId: payload.sub };
  }
}

/** Global guard: every route requires a valid access token unless marked @Public(). */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokenService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [ctx.getHandler(), ctx.getClass()])) return true;
    const req = ctx.switchToHttp().getRequest<AppRequest>();
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) throw new UnauthorizedException('Missing access token');
    try {
      const { userId } = await this.tokens.verifyAccessToken(header.slice(7).trim());
      req.user = { id: userId };
      return true;
    } catch {
      throw new UnauthorizedException('Invalid or expired access token');
    }
  }
}

/**
 * Global guard enforcing tenant isolation: any route with an `:orgId` param requires the
 * caller to be a member of that organization with at least the required role.
 * Non-members get 404 (not 403) so organization ids cannot be probed.
 */
@Injectable()
export class OrgGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(PRISMA) private readonly prisma: Db,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<AppRequest>();
    const orgId = req.params?.orgId;
    if (!orgId) return true;
    if (!req.user) throw new UnauthorizedException();
    const membership = await this.prisma.membership.findUnique({
      where: { organizationId_userId: { organizationId: String(orgId), userId: req.user.id } },
      select: { role: true },
    });
    if (!membership) throw new NotFoundException('Organization not found');
    const declared = this.reflector.getAllAndOverride<Role | undefined>(REQUIRED_ROLE, [ctx.getHandler(), ctx.getClass()]);
    const required: Role = declared ?? (req.method === 'GET' || req.method === 'HEAD' ? 'VIEWER' : 'MEMBER');
    if (!hasRole(membership.role, required)) throw new ForbiddenException(`Requires ${required} role`);
    req.org = { orgId: String(orgId), role: membership.role, userId: req.user.id };
    return true;
  }
}

/** Append-only audit trail of security-relevant changes. */
@Injectable()
export class AuditService {
  constructor(@Inject(PRISMA) private readonly prisma: Db) {}

  async record(entry: {
    organizationId: string;
    actorId: string | null;
    action: string;
    targetType: string;
    targetId?: string | null;
    metadata?: Record<string, unknown>;
    ip?: string | null;
  }) {
    await this.prisma.auditLog.create({
      data: {
        organizationId: entry.organizationId,
        actorId: entry.actorId,
        action: entry.action,
        targetType: entry.targetType,
        targetId: entry.targetId ?? null,
        metadata: (entry.metadata ?? {}) as object,
        ip: entry.ip ?? null,
      },
    });
  }
}
