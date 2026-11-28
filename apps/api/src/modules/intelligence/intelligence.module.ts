import { Controller, Get, HttpCode, Inject, Injectable, Module, NotFoundException, Param, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Prisma } from '@di/db';
import {
  HEALTH_STATUSES,
  SEVERITIES,
  type HealthStatus,
  type ImpactDto,
  type IncidentDto,
  type OverviewDto,
  type Paginated,
  type ProjectRiskDto,
  type ProviderIncidentDto,
  type RiskFactorDto,
  type Severity,
  type VulnerabilityFindingDto,
} from '@di/shared-types';
import { incidentListQuerySchema, vulnerabilityListQuerySchema, z } from '@di/validation';
import { Org, ZodPipe, ZodQuery, type OrgContext } from '../../common/http.js';
import { PRISMA, QueueService, type Db } from '../../common/infra.module.js';
import { AuditService } from '../../common/security.js';
import { advisoryDto } from '../vulnerabilities/advisory-dto.js';

const ACTIVE_PROVIDER: Prisma.ProviderIncidentWhereInput = { status: { in: ['INVESTIGATING', 'IDENTIFIED', 'MONITORING', 'IN_PROGRESS'] } };

const incidentInclude = {
  projects: { include: { project: { select: { id: true, name: true } } } },
} satisfies Prisma.IncidentInclude;

function incidentDto(i: Prisma.IncidentGetPayload<{ include: typeof incidentInclude }>, events?: { id: string; at: Date; type: string; message: string }[]): IncidentDto {
  return {
    id: i.id,
    kind: i.kind,
    status: i.status,
    severity: i.severity,
    title: i.title,
    summary: i.summary,
    serviceId: i.serviceId,
    advisoryId: i.advisoryId,
    providerIncidentId: i.providerIncidentId,
    openedAt: i.openedAt.toISOString(),
    resolvedAt: i.resolvedAt?.toISOString() ?? null,
    affectedProjects: i.projects.map((p) => p.project),
    ...(events ? { events: events.map((e) => ({ id: e.id, at: e.at.toISOString(), type: e.type, message: e.message })) } : {}),
  };
}

@Injectable()
export class IntelligenceService {
  constructor(
    @Inject(PRISMA) private readonly prisma: Db,
    private readonly queues: QueueService,
    private readonly audit: AuditService,
  ) {}

  // ---------------------------------------------------------------- vulnerabilities

  async vulnerabilities(ctx: OrgContext, q: z.infer<typeof vulnerabilityListQuerySchema>): Promise<Paginated<VulnerabilityFindingDto>> {
    const where: Prisma.FindingWhereInput = {
      organizationId: ctx.orgId,
      resolvedAt: null,
      dependency: { removedAt: null, ...(q.projectId ? { projectId: q.projectId } : {}) },
      advisory: {
        withdrawnAt: null,
        ...(q.severity ? { severity: q.severity } : {}),
        ...(q.malicious ? { malicious: q.malicious === 'true' } : {}),
      },
      ...(q.q
        ? {
            OR: [
              { dependency: { package: { name: { contains: q.q, mode: 'insensitive' } } } },
              { advisory: { sourceId: { contains: q.q, mode: 'insensitive' } } },
              { advisory: { aliases: { has: q.q.toUpperCase() } } },
            ],
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.finding.findMany({
        where,
        include: {
          advisory: { include: { affected: true } },
          dependency: { include: { package: true, project: { select: { name: true } }, repository: { select: { fullName: true } } } },
        },
        orderBy: [{ advisory: { malicious: 'desc' } }, { advisory: { severity: 'asc' } }, { firstDetectedAt: 'desc' }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.prisma.finding.count({ where }),
    ]);
    return {
      items: rows.map((f) => {
        const d = f.dependency;
        const aff = f.advisory.affected.find((a) => a.ecosystem === d.package.ecosystem && a.packageName === d.package.name);
        return {
          advisory: advisoryDto(f.advisory),
          ecosystem: d.package.ecosystem,
          packageName: d.package.name,
          installedVersion: d.version ?? '',
          affectedRanges: aff?.rangesText ?? [],
          patchedVersions: aff?.patched ?? [],
          dependencyId: d.id,
          projectId: d.projectId,
          projectName: d.project.name,
          repositoryFullName: d.repository?.fullName ?? null,
        };
      }),
      total,
      page: q.page,
      pageSize: q.pageSize,
    };
  }

  /** Advisories are public data; the impact section is restricted to the caller's org. */
  async advisory(ctx: OrgContext, id: string): Promise<{ advisory: ReturnType<typeof advisoryDto>; impact: ImpactDto }> {
    const a = await this.prisma.advisory.findFirst({ where: { OR: [{ id }, { sourceId: id }] } });
    if (!a) throw new NotFoundException('Advisory not found');
    const findings = await this.prisma.finding.findMany({
      where: { organizationId: ctx.orgId, advisoryId: a.id, resolvedAt: null, dependency: { removedAt: null } },
      include: { dependency: { include: { project: { select: { id: true, name: true } }, repository: { select: { fullName: true } } } } },
    });
    const byProject = new Map<string, ImpactDto['projects'][number]>();
    for (const f of findings) {
      const p = f.dependency.project;
      const entry = byProject.get(p.id) ?? { id: p.id, name: p.name, repositories: [], installedVersions: [], services: [] };
      if (f.dependency.repository && !entry.repositories.includes(f.dependency.repository.fullName)) entry.repositories.push(f.dependency.repository.fullName);
      if (f.dependency.version && !entry.installedVersions.includes(f.dependency.version)) entry.installedVersions.push(f.dependency.version);
      byProject.set(p.id, entry);
    }
    return {
      advisory: advisoryDto(a),
      impact: { subject: { type: 'ADVISORY', id: a.id, label: a.sourceId }, projects: [...byProject.values()] },
    };
  }

  // ---------------------------------------------------------------- incidents

  async incidents(ctx: OrgContext, q: z.infer<typeof incidentListQuerySchema>): Promise<Paginated<IncidentDto>> {
    const where: Prisma.IncidentWhereInput = {
      organizationId: ctx.orgId,
      ...(q.status ? { status: q.status } : {}),
      ...(q.kind ? { kind: q.kind } : {}),
      ...(q.q ? { title: { contains: q.q, mode: 'insensitive' } } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.incident.findMany({ where, include: incidentInclude, orderBy: [{ openedAt: 'desc' }], skip: (q.page - 1) * q.pageSize, take: q.pageSize }),
      this.prisma.incident.count({ where }),
    ]);
    return { items: rows.map((r) => incidentDto(r)), total, page: q.page, pageSize: q.pageSize };
  }

  async incident(ctx: OrgContext, id: string): Promise<IncidentDto> {
    const i = await this.prisma.incident.findFirst({ where: { id, organizationId: ctx.orgId }, include: { ...incidentInclude, events: { orderBy: { at: 'asc' } } } });
    if (!i) throw new NotFoundException('Incident not found');
    return incidentDto(i, i.events);
  }

  async resolveIncident(ctx: OrgContext, id: string): Promise<IncidentDto> {
    const i = await this.prisma.incident.findFirst({ where: { id, organizationId: ctx.orgId } });
    if (!i) throw new NotFoundException('Incident not found');
    if (i.status !== 'RESOLVED') {
      await this.prisma.incident.update({
        where: { id },
        data: { status: 'RESOLVED', resolvedAt: new Date(), openKey: null, events: { create: { type: 'RESOLVED_MANUALLY', message: 'Resolved manually by a team member' } } },
      });
      await this.audit.record({ organizationId: ctx.orgId, actorId: ctx.userId, action: 'incident.resolved', targetType: 'incident', targetId: id });
    }
    return this.incident(ctx, id);
  }

  async providerIncidents(ctx: OrgContext, scope: 'relevant' | 'all'): Promise<ProviderIncidentDto[]> {
    const used = await this.usedProviderSlugs(ctx.orgId);
    const since = new Date(Date.now() - 14 * 86_400_000);
    const rows = await this.prisma.providerIncident.findMany({
      where: {
        OR: [ACTIVE_PROVIDER, { startedAt: { gte: since } }],
        ...(scope === 'relevant' ? { provider: { slug: { in: used } } } : {}),
      },
      include: { provider: true },
      orderBy: { startedAt: 'desc' },
      take: 200,
    });
    return rows.map((r) => ({
      id: r.id,
      providerSlug: r.provider.slug,
      providerName: r.provider.name,
      externalId: r.externalId,
      title: r.title,
      status: r.status,
      impact: r.impact,
      components: r.components,
      startedAt: r.startedAt.toISOString(),
      resolvedAt: r.resolvedAt?.toISOString() ?? null,
      url: r.url,
      source: r.source,
    }));
  }

  private async usedProviderSlugs(orgId: string) {
    const rows = await this.prisma.service.findMany({ where: { organizationId: orgId, providerSlug: { not: null } }, select: { providerSlug: true }, distinct: ['providerSlug'] });
    return rows.map((r) => r.providerSlug!);
  }

  // ---------------------------------------------------------------- risk & overview

  async risk(ctx: OrgContext): Promise<ProjectRiskDto[]> {
    const projects = await this.prisma.project.findMany({
      where: { organizationId: ctx.orgId },
      select: { id: true, name: true, riskSnapshots: { orderBy: { computedAt: 'desc' }, take: 2 } },
    });
    return projects
      .map((p) => {
        const [latest, prev] = p.riskSnapshots;
        return {
          projectId: p.id,
          projectName: p.name,
          score: latest?.score ?? 0,
          level: (latest?.level ?? 'LOW') as ProjectRiskDto['level'],
          factors: (latest?.factors as unknown as RiskFactorDto[]) ?? [],
          computedAt: latest?.computedAt.toISOString() ?? new Date(0).toISOString(),
          previousScore: prev?.score ?? null,
        };
      })
      .sort((a, b) => b.score - a.score);
  }

  async overview(ctx: OrgContext): Promise<OverviewDto> {
    const org = ctx.orgId;
    const [projects, dependencies, services, statusGroups, sevRows, openIncidents, used, recent, risks] = await Promise.all([
      this.prisma.project.count({ where: { organizationId: org } }),
      this.prisma.projectDependency.count({ where: { organizationId: org, removedAt: null } }),
      this.prisma.service.count({ where: { organizationId: org } }),
      this.prisma.service.groupBy({ by: ['status'], where: { organizationId: org }, _count: { _all: true } }),
      this.prisma.$queryRaw<{ severity: Severity; n: bigint }[]>`
        SELECT a.severity, COUNT(*)::bigint AS n FROM "Finding" f
        JOIN "Advisory" a ON a.id = f."advisoryId"
        JOIN "ProjectDependency" d ON d.id = f."dependencyId"
        WHERE f."organizationId" = ${org} AND f."resolvedAt" IS NULL AND d."removedAt" IS NULL AND a."withdrawnAt" IS NULL
        GROUP BY a.severity`,
      this.prisma.incident.count({ where: { organizationId: org, status: { not: 'RESOLVED' } } }),
      this.usedProviderSlugs(org),
      this.prisma.incident.findMany({ where: { organizationId: org }, include: incidentInclude, orderBy: { openedAt: 'desc' }, take: 5 }),
      this.risk(ctx),
    ]);
    const activeProviderIncidents = used.length
      ? await this.prisma.providerIncident.count({ where: { ...ACTIVE_PROVIDER, provider: { slug: { in: used } } } })
      : 0;
    const servicesByStatus = Object.fromEntries(HEALTH_STATUSES.map((s) => [s, 0])) as Record<HealthStatus, number>;
    for (const g of statusGroups) servicesByStatus[g.status] = g._count._all;
    const vulnerabilitiesBySeverity = Object.fromEntries(SEVERITIES.map((s) => [s, 0])) as Record<Severity, number>;
    for (const r of sevRows) vulnerabilitiesBySeverity[r.severity] = Number(r.n);
    return {
      projects,
      dependencies,
      services,
      servicesByStatus,
      vulnerabilitiesBySeverity,
      openIncidents,
      activeProviderIncidents,
      topRisks: risks.slice(0, 5),
      recentIncidents: recent.map((r) => incidentDto(r)),
    };
  }

  /** Daily counts of newly detected findings, opened incidents and mean risk score. */
  async trends(ctx: OrgContext, days: number) {
    const since = new Date(Date.now() - days * 86_400_000);
    const [vulns, incidents, risk] = await Promise.all([
      this.prisma.$queryRaw<{ day: Date; n: bigint }[]>`
        SELECT date_trunc('day', "firstDetectedAt") AS day, COUNT(*)::bigint AS n FROM "Finding"
        WHERE "organizationId" = ${ctx.orgId} AND "firstDetectedAt" >= ${since} GROUP BY 1`,
      this.prisma.$queryRaw<{ day: Date; n: bigint }[]>`
        SELECT date_trunc('day', "openedAt") AS day, COUNT(*)::bigint AS n FROM "Incident"
        WHERE "organizationId" = ${ctx.orgId} AND "openedAt" >= ${since} GROUP BY 1`,
      this.prisma.$queryRaw<{ day: Date; avg: number }[]>`
        SELECT date_trunc('day', "computedAt") AS day, AVG(score)::float AS avg FROM "RiskSnapshot"
        WHERE "organizationId" = ${ctx.orgId} AND "computedAt" >= ${since} GROUP BY 1`,
    ]);
    const key = (d: Date) => d.toISOString().slice(0, 10);
    const v = new Map(vulns.map((r) => [key(r.day), Number(r.n)]));
    const i = new Map(incidents.map((r) => [key(r.day), Number(r.n)]));
    const rk = new Map(risk.map((r) => [key(r.day), Math.round(r.avg * 10) / 10]));
    return Array.from({ length: days }, (_, n) => {
      const day = key(new Date(Date.now() - (days - 1 - n) * 86_400_000));
      return { day, vulnerabilities: v.get(day) ?? 0, incidents: i.get(day) ?? 0, avgRisk: rk.get(day) ?? null };
    });
  }

  async recomputeRisk(ctx: OrgContext) {
    await this.queues.risk({ organizationId: ctx.orgId });
    return { queued: true as const };
  }
}

const providerQuery = z.object({ scope: z.enum(['relevant', 'all']).default('relevant') });
const trendsQuery = z.object({ days: z.coerce.number().int().min(1).max(180).default(30) });

@ApiTags('intelligence')
@Controller('orgs/:orgId')
export class IntelligenceController {
  constructor(private readonly svc: IntelligenceService) {}

  @Get('overview')
  overview(@Org() ctx: OrgContext) {
    return this.svc.overview(ctx);
  }

  @Get('vulnerabilities')
  @ZodQuery(vulnerabilityListQuerySchema)
  vulnerabilities(@Org() ctx: OrgContext, @Query(new ZodPipe(vulnerabilityListQuerySchema)) q: z.infer<typeof vulnerabilityListQuerySchema>) {
    return this.svc.vulnerabilities(ctx, q);
  }

  @Get('advisories/:id')
  advisory(@Org() ctx: OrgContext, @Param('id') id: string) {
    return this.svc.advisory(ctx, id);
  }

  @Get('incidents')
  @ZodQuery(incidentListQuerySchema)
  incidents(@Org() ctx: OrgContext, @Query(new ZodPipe(incidentListQuerySchema)) q: z.infer<typeof incidentListQuerySchema>) {
    return this.svc.incidents(ctx, q);
  }

  @Get('incidents/:id')
  incident(@Org() ctx: OrgContext, @Param('id') id: string) {
    return this.svc.incident(ctx, id);
  }

  @Post('incidents/:id/resolve')
  @HttpCode(200)
  resolve(@Org() ctx: OrgContext, @Param('id') id: string) {
    return this.svc.resolveIncident(ctx, id);
  }

  @Get('provider-incidents')
  @ZodQuery(providerQuery)
  providerIncidents(@Org() ctx: OrgContext, @Query(new ZodPipe(providerQuery)) q: z.infer<typeof providerQuery>) {
    return this.svc.providerIncidents(ctx, q.scope);
  }

  @Get('risk')
  risk(@Org() ctx: OrgContext) {
    return this.svc.risk(ctx);
  }

  @Post('risk/recompute')
  @HttpCode(202)
  recompute(@Org() ctx: OrgContext) {
    return this.svc.recomputeRisk(ctx);
  }

  @Get('analytics/trends')
  @ZodQuery(trendsQuery)
  trends(@Org() ctx: OrgContext, @Query(new ZodPipe(trendsQuery)) q: z.infer<typeof trendsQuery>) {
    return this.svc.trends(ctx, q.days);
  }
}


@Module({ controllers: [IntelligenceController], providers: [IntelligenceService, AuditService] })
export class IntelligenceModule {}
