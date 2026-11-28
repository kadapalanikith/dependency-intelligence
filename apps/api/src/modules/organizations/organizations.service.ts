import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { isUniqueViolation } from '@di/db';
import { randomToken, sha256 } from '@di/engine';
import {
  hasRole,
  ROLE_RANK,
  type InvitationDto,
  type MemberDto,
  type OrganizationDto,
  type Role,
  type TransactionalEmailJob,
} from '@di/shared-types';
import type { CreateInvitationInput, CreateOrganizationInput } from '@di/validation';
import { API_ENV, type ApiEnv } from '../../config/env.js';
import { PRISMA, QueueService, type Db } from '../../common/infra.module.js';
import { AuditService } from '../../common/security.js';
import type { OrgContext } from '../../common/http.js';
import { shortSuffix, slugify } from '../../common/util.js';

const INVITE_TTL_DAYS = 7;

@Injectable()
export class OrganizationsService {
  constructor(
    @Inject(PRISMA) private readonly prisma: Db,
    @Inject(API_ENV) private readonly env: ApiEnv,
    private readonly queues: QueueService,
    private readonly audit: AuditService,
  ) {}

  async listForUser(userId: string): Promise<OrganizationDto[]> {
    const ms = await this.prisma.membership.findMany({
      where: { userId },
      include: { organization: true },
      orderBy: { createdAt: 'asc' },
    });
    return ms.map((m) => this.toDto(m.organization, m.role));
  }

  async create(userId: string, input: CreateOrganizationInput): Promise<OrganizationDto> {
    const base = input.slug ?? slugify(input.name);
    for (let attempt = 0; attempt < 5; attempt++) {
      const slug = attempt === 0 ? base : `${base}-${shortSuffix()}`;
      try {
        const org = await this.prisma.organization.create({
          data: {
            name: input.name,
            slug,
            memberships: { create: { userId, role: 'OWNER' } },
            subscription: { create: {} },
          },
        });
        await this.audit.record({ organizationId: org.id, actorId: userId, action: 'organization.created', targetType: 'organization', targetId: org.id });
        return this.toDto(org, 'OWNER');
      } catch (e) {
        if (!isUniqueViolation(e)) throw e;
        if (input.slug) throw new ConflictException('Organization slug is already taken');
      }
    }
    throw new ConflictException('Could not allocate a unique slug');
  }

  async get(ctx: OrgContext): Promise<OrganizationDto> {
    const org = await this.prisma.organization.findUniqueOrThrow({ where: { id: ctx.orgId } });
    return this.toDto(org, ctx.role);
  }

  async rename(ctx: OrgContext, name: string): Promise<OrganizationDto> {
    const org = await this.prisma.organization.update({ where: { id: ctx.orgId }, data: { name } });
    await this.audit.record({ organizationId: ctx.orgId, actorId: ctx.userId, action: 'organization.renamed', targetType: 'organization', targetId: ctx.orgId, metadata: { name } });
    return this.toDto(org, ctx.role);
  }

  async remove(ctx: OrgContext) {
    await this.prisma.organization.delete({ where: { id: ctx.orgId } });
  }

  // ---------------------------------------------------------------------------
  // Members
  // ---------------------------------------------------------------------------

  async members(ctx: OrgContext): Promise<MemberDto[]> {
    const ms = await this.prisma.membership.findMany({
      where: { organizationId: ctx.orgId },
      include: { user: { select: { email: true, name: true } } },
      orderBy: { createdAt: 'asc' },
    });
    return ms.map((m) => ({ userId: m.userId, email: m.user.email, name: m.user.name, role: m.role, joinedAt: m.createdAt.toISOString() }));
  }

  /**
   * Role changes: the actor must outrank or equal the target's current role, may not grant a
   * role above their own, only owners manage owners, and the last owner can't be demoted.
   */
  async updateMemberRole(ctx: OrgContext, userId: string, role: Role): Promise<MemberDto> {
    const target = await this.findMember(ctx.orgId, userId);
    this.assertCanManage(ctx.role, target.role, role);
    if (target.role === 'OWNER' && role !== 'OWNER') await this.assertNotLastOwner(ctx.orgId);
    const m = await this.prisma.membership.update({
      where: { id: target.id },
      data: { role },
      include: { user: { select: { email: true, name: true } } },
    });
    await this.audit.record({ organizationId: ctx.orgId, actorId: ctx.userId, action: 'member.role_changed', targetType: 'user', targetId: userId, metadata: { from: target.role, to: role } });
    return { userId, email: m.user.email, name: m.user.name, role: m.role, joinedAt: m.createdAt.toISOString() };
  }

  async removeMember(ctx: OrgContext, userId: string) {
    const target = await this.findMember(ctx.orgId, userId);
    const leavingSelf = userId === ctx.userId;
    if (!leavingSelf) {
      if (!hasRole(ctx.role, 'ADMIN')) throw new ForbiddenException('Requires ADMIN role');
      this.assertCanManage(ctx.role, target.role, target.role);
    }
    if (target.role === 'OWNER') await this.assertNotLastOwner(ctx.orgId);
    await this.prisma.membership.delete({ where: { id: target.id } });
    await this.audit.record({ organizationId: ctx.orgId, actorId: ctx.userId, action: leavingSelf ? 'member.left' : 'member.removed', targetType: 'user', targetId: userId });
  }

  private assertCanManage(actor: Role, current: Role, next: Role) {
    if (!hasRole(actor, 'ADMIN')) throw new ForbiddenException('Requires ADMIN role');
    if ((current === 'OWNER' || next === 'OWNER') && actor !== 'OWNER') throw new ForbiddenException('Only owners can manage owners');
    if (ROLE_RANK[next] > ROLE_RANK[actor] || ROLE_RANK[current] > ROLE_RANK[actor]) {
      throw new ForbiddenException('Cannot manage a member with a higher role than your own');
    }
  }

  private async assertNotLastOwner(orgId: string) {
    const owners = await this.prisma.membership.count({ where: { organizationId: orgId, role: 'OWNER' } });
    if (owners <= 1) throw new BadRequestException('An organization must keep at least one owner');
  }

  private async findMember(orgId: string, userId: string) {
    const m = await this.prisma.membership.findUnique({ where: { organizationId_userId: { organizationId: orgId, userId } } });
    if (!m) throw new NotFoundException('Member not found');
    return m;
  }

  // ---------------------------------------------------------------------------
  // Invitations
  // ---------------------------------------------------------------------------

  async invitations(ctx: OrgContext): Promise<InvitationDto[]> {
    const inv = await this.prisma.invitation.findMany({
      where: { organizationId: ctx.orgId, revokedAt: null, acceptedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
    });
    return inv.map((i) => this.invitationDto(i));
  }

  async invite(ctx: OrgContext, input: CreateInvitationInput): Promise<InvitationDto> {
    if (ROLE_RANK[input.role] > ROLE_RANK[ctx.role]) throw new ForbiddenException('Cannot invite with a role above your own');
    const already = await this.prisma.membership.findFirst({ where: { organizationId: ctx.orgId, user: { email: input.email } } });
    if (already) throw new ConflictException('This person is already a member');
    const token = randomToken(32);
    const inv = await this.prisma.invitation.create({
      data: {
        organizationId: ctx.orgId,
        email: input.email,
        role: input.role,
        tokenHash: sha256(token),
        invitedById: ctx.userId,
        expiresAt: new Date(Date.now() + INVITE_TTL_DAYS * 86_400_000),
      },
      include: { organization: { select: { name: true } } },
    });
    await this.audit.record({ organizationId: ctx.orgId, actorId: ctx.userId, action: 'invitation.created', targetType: 'invitation', targetId: inv.id, metadata: { email: input.email, role: input.role } });
    const link = `${this.env.APP_URL}/invite/${token}`;
    const job: TransactionalEmailJob = {
      kind: 'transactional',
      to: input.email,
      subject: `You're invited to ${inv.organization.name} on Dependency Intelligence`,
      text: `You have been invited to join ${inv.organization.name} as ${input.role}.\n\nAccept the invitation: ${link}\n\nThis link expires in ${INVITE_TTL_DAYS} days.`,
    };
    await this.queues.email(job);
    return { ...this.invitationDto(inv), token };
  }

  async revokeInvitation(ctx: OrgContext, id: string) {
    const r = await this.prisma.invitation.updateMany({ where: { id, organizationId: ctx.orgId, acceptedAt: null, revokedAt: null }, data: { revokedAt: new Date() } });
    if (!r.count) throw new NotFoundException('Invitation not found');
    await this.audit.record({ organizationId: ctx.orgId, actorId: ctx.userId, action: 'invitation.revoked', targetType: 'invitation', targetId: id });
  }

  /** The signed-in user's email must match the invited address. */
  async accept(userId: string, token: string): Promise<OrganizationDto> {
    const inv = await this.prisma.invitation.findUnique({ where: { tokenHash: sha256(token) }, include: { organization: true } });
    if (!inv || inv.revokedAt || inv.acceptedAt || inv.expiresAt <= new Date()) throw new NotFoundException('Invitation is invalid or has expired');
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (user.email !== inv.email) throw new ForbiddenException('This invitation was sent to a different email address');
    await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.invitation.updateMany({ where: { id: inv.id, acceptedAt: null }, data: { acceptedAt: new Date() } });
      if (!claimed.count) throw new NotFoundException('Invitation is invalid or has expired');
      await tx.membership.upsert({
        where: { organizationId_userId: { organizationId: inv.organizationId, userId } },
        create: { organizationId: inv.organizationId, userId, role: inv.role },
        update: {},
      });
    });
    await this.audit.record({ organizationId: inv.organizationId, actorId: userId, action: 'invitation.accepted', targetType: 'invitation', targetId: inv.id });
    const m = await this.prisma.membership.findUniqueOrThrow({ where: { organizationId_userId: { organizationId: inv.organizationId, userId } } });
    return this.toDto(inv.organization, m.role);
  }

  async auditLog(ctx: OrgContext, page: number, pageSize: number) {
    const [items, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where: { organizationId: ctx.orgId },
        include: { actor: { select: { email: true } } },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.auditLog.count({ where: { organizationId: ctx.orgId } }),
    ]);
    return {
      items: items.map((a) => ({
        id: a.id,
        actorEmail: a.actor?.email ?? null,
        action: a.action,
        targetType: a.targetType,
        targetId: a.targetId,
        metadata: a.metadata as Record<string, unknown>,
        createdAt: a.createdAt.toISOString(),
      })),
      total,
      page,
      pageSize,
    };
  }

  private toDto(o: { id: string; name: string; slug: string; createdAt: Date }, role: Role): OrganizationDto {
    return { id: o.id, name: o.name, slug: o.slug, role, createdAt: o.createdAt.toISOString() };
  }

  private invitationDto(i: { id: string; email: string; role: Role; expiresAt: Date; createdAt: Date; acceptedAt: Date | null }): InvitationDto {
    return { id: i.id, email: i.email, role: i.role, expiresAt: i.expiresAt.toISOString(), createdAt: i.createdAt.toISOString(), acceptedAt: i.acceptedAt?.toISOString() ?? null };
  }
}
