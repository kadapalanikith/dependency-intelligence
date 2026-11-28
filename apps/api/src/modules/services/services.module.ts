import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Inject, Injectable, Module, NotFoundException, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Prisma, Service } from '@di/db';
import { BlockedDestinationError, computeMetrics, validateDestination } from '@di/engine';
import type { HealthCheckDto, ServiceDto, ServiceMetricsDto } from '@di/shared-types';
import { createServiceSchema, metricsQuerySchema, updateServiceSchema, z, type CreateServiceInput, type UpdateServiceInput } from '@di/validation';
import { API_ENV, type ApiEnv } from '../../config/env.js';
import { Org, ZodBody, ZodPipe, ZodQuery, type OrgContext } from '../../common/http.js';
import { PRISMA, QueueService, type Db } from '../../common/infra.module.js';
import { AuditService } from '../../common/security.js';
import { ProjectsModule, ProjectsService } from '../projects/projects.module.js';

const serviceInclude = { project: { select: { name: true } } } satisfies Prisma.ServiceInclude;

export const serviceDto = (s: Service & { project: { name: string } }): ServiceDto => ({
  id: s.id,
  projectId: s.projectId,
  projectName: s.project.name,
  name: s.name,
  category: s.category,
  environment: s.environment,
  endpoint: s.endpoint,
  documentationUrl: s.documentationUrl,
  providerSlug: s.providerSlug,
  monitoringEnabled: s.monitoringEnabled,
  checkMethod: s.checkMethod,
  intervalSeconds: s.intervalSeconds,
  timeoutMs: s.timeoutMs,
  expectedStatusMin: s.expectedStatusMin,
  expectedStatusMax: s.expectedStatusMax,
  degradedLatencyMs: s.degradedLatencyMs,
  status: s.status,
  statusReason: s.statusReason,
  lastCheckedAt: s.lastCheckedAt?.toISOString() ?? null,
  createdAt: s.createdAt.toISOString(),
});

const checksQuery = z.object({ limit: z.coerce.number().int().min(1).max(500).default(50) });
const listQuery = z.object({ projectId: z.string().max(64).optional() });

@Injectable()
export class ServicesService {
  constructor(
    @Inject(PRISMA) private readonly prisma: Db,
    @Inject(API_ENV) private readonly env: ApiEnv,
    private readonly projects: ProjectsService,
    private readonly queues: QueueService,
    private readonly audit: AuditService,
  ) {}

  /** Write-time SSRF validation (syntax + DNS). The worker re-validates at connect time. */
  private async validateEndpoint(endpoint: string | null | undefined) {
    if (!endpoint) return;
    try {
      await validateDestination(endpoint, {
        allowedPorts: this.env.MONITOR_ALLOWED_PORTS.map(Number).filter(Number.isInteger),
        allowPrivateNetworks: this.env.MONITOR_ALLOW_PRIVATE_NETWORKS,
      });
    } catch (e) {
      if (e instanceof BlockedDestinationError) throw new BadRequestException(`Endpoint not allowed: ${e.message.replace('Destination blocked: ', '')}`);
      const code = (e as { code?: string }).code;
      if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') throw new BadRequestException('Endpoint hostname does not resolve');
      throw e;
    }
  }

  private async find(ctx: OrgContext, id: string) {
    const s = await this.prisma.service.findFirst({ where: { id, organizationId: ctx.orgId }, include: serviceInclude });
    if (!s) throw new NotFoundException('Service not found');
    return s;
  }

  async list(ctx: OrgContext, projectId?: string) {
    const rows = await this.prisma.service.findMany({
      where: { organizationId: ctx.orgId, ...(projectId ? { projectId } : {}) },
      include: serviceInclude,
      orderBy: [{ project: { name: 'asc' } }, { name: 'asc' }],
    });
    return rows.map(serviceDto);
  }

  async get(ctx: OrgContext, id: string) {
    return serviceDto(await this.find(ctx, id));
  }

  async create(ctx: OrgContext, input: CreateServiceInput) {
    await this.projects.assertProject(ctx.orgId, input.projectId);
    await this.validateEndpoint(input.endpoint);
    const s = await this.prisma.service.create({
      data: { ...input, organizationId: ctx.orgId, endpoint: input.endpoint ?? null, documentationUrl: input.documentationUrl ?? null, providerSlug: input.providerSlug ?? null },
      include: serviceInclude,
    });
    await this.audit.record({ organizationId: ctx.orgId, actorId: ctx.userId, action: 'service.created', targetType: 'service', targetId: s.id, metadata: { name: s.name, endpoint: s.endpoint } });
    if (s.monitoringEnabled) await this.queues.healthCheck({ serviceId: s.id });
    return serviceDto(s);
  }

  async update(ctx: OrgContext, id: string, input: UpdateServiceInput) {
    const current = await this.find(ctx, id);
    const merged = { ...current, ...input };
    if (merged.expectedStatusMin > merged.expectedStatusMax) throw new BadRequestException('expectedStatusMin must be ≤ expectedStatusMax');
    if (merged.monitoringEnabled && !merged.endpoint) throw new BadRequestException('An endpoint is required to enable monitoring');
    if (input.endpoint !== undefined) await this.validateEndpoint(input.endpoint);
    const s = await this.prisma.service.update({
      where: { id },
      data: {
        ...input,
        // Changing what is monitored invalidates the current status.
        ...(input.endpoint !== undefined && input.endpoint !== current.endpoint ? { status: 'UNKNOWN', statusReason: 'Endpoint changed', lastCheckedAt: null } : {}),
        ...(input.monitoringEnabled === false ? { status: 'UNKNOWN', statusReason: 'Monitoring disabled' } : {}),
      },
      include: serviceInclude,
    });
    await this.audit.record({ organizationId: ctx.orgId, actorId: ctx.userId, action: 'service.updated', targetType: 'service', targetId: id, metadata: input as Record<string, unknown> });
    if (s.monitoringEnabled && (input.endpoint !== undefined || input.monitoringEnabled)) await this.queues.healthCheck({ serviceId: s.id });
    return serviceDto(s);
  }

  async remove(ctx: OrgContext, id: string) {
    const s = await this.find(ctx, id);
    await this.prisma.service.delete({ where: { id } });
    await this.audit.record({ organizationId: ctx.orgId, actorId: ctx.userId, action: 'service.deleted', targetType: 'service', targetId: id, metadata: { name: s.name } });
  }

  async checks(ctx: OrgContext, id: string, limit: number): Promise<HealthCheckDto[]> {
    await this.find(ctx, id);
    const rows = await this.prisma.healthCheck.findMany({ where: { serviceId: id, organizationId: ctx.orgId }, orderBy: { checkedAt: 'desc' }, take: limit });
    return rows.map((c) => ({ id: c.id, checkedAt: c.checkedAt.toISOString(), outcome: c.outcome, httpStatus: c.httpStatus, latencyMs: c.latencyMs, error: c.error }));
  }

  async metrics(ctx: OrgContext, id: string, hours: number): Promise<ServiceMetricsDto> {
    const s = await this.find(ctx, id);
    const since = new Date(Date.now() - hours * 3600_000);
    const rows = await this.prisma.healthCheck.findMany({
      where: { serviceId: id, organizationId: ctx.orgId, checkedAt: { gte: since } },
      orderBy: { checkedAt: 'asc' },
      select: { checkedAt: true, outcome: true, httpStatus: true, latencyMs: true },
    });
    const m = computeMetrics(rows, s);
    const bucketMs = (hours <= 24 ? 1 : hours <= 168 ? 6 : 24) * 3600_000;
    const buckets = new Map<number, { lat: number[]; checks: number; failures: number }>();
    for (const r of rows) {
      const k = Math.floor(r.checkedAt.getTime() / bucketMs) * bucketMs;
      const b = buckets.get(k) ?? { lat: [], checks: 0, failures: 0 };
      if (r.outcome !== 'BLOCKED') b.checks++;
      const up = r.outcome === 'SUCCESS' && r.httpStatus !== null && r.httpStatus >= s.expectedStatusMin && r.httpStatus <= s.expectedStatusMax;
      if (!up && r.outcome !== 'BLOCKED') b.failures++;
      if (r.outcome === 'SUCCESS' && r.latencyMs !== null) b.lat.push(r.latencyMs);
      buckets.set(k, b);
    }
    return {
      windowHours: hours,
      ...m,
      series: [...buckets.entries()].map(([k, b]) => ({
        bucketStart: new Date(k).toISOString(),
        avgLatencyMs: b.lat.length ? Math.round(b.lat.reduce((x, y) => x + y, 0) / b.lat.length) : null,
        checks: b.checks,
        failures: b.failures,
      })),
    };
  }

  async checkNow(ctx: OrgContext, id: string) {
    const s = await this.find(ctx, id);
    if (!s.monitoringEnabled || !s.endpoint) throw new BadRequestException('Monitoring is not enabled for this service');
    // Rate-limit manual checks to one per 30s per service via a deterministic job id.
    await this.queues.healthCheck({ serviceId: id }, { jobId: `manual-${id}-${Math.floor(Date.now() / 30_000)}` });
    return { queued: true as const };
  }
}

@ApiTags('services')
@Controller('orgs/:orgId/services')
export class ServicesController {
  constructor(private readonly services: ServicesService) {}

  @Get()
  @ZodQuery(listQuery)
  list(@Org() ctx: OrgContext, @Query(new ZodPipe(listQuery)) q: z.infer<typeof listQuery>) {
    return this.services.list(ctx, q.projectId);
  }

  @Post()
  @ZodBody(createServiceSchema)
  create(@Org() ctx: OrgContext, @Body(new ZodPipe(createServiceSchema)) body: CreateServiceInput) {
    return this.services.create(ctx, body);
  }

  @Get(':id')
  get(@Org() ctx: OrgContext, @Param('id') id: string) {
    return this.services.get(ctx, id);
  }

  @Patch(':id')
  @ZodBody(updateServiceSchema)
  update(@Org() ctx: OrgContext, @Param('id') id: string, @Body(new ZodPipe(updateServiceSchema)) body: UpdateServiceInput) {
    return this.services.update(ctx, id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Org() ctx: OrgContext, @Param('id') id: string) {
    return this.services.remove(ctx, id);
  }

  @Get(':id/checks')
  @ZodQuery(checksQuery)
  checks(@Org() ctx: OrgContext, @Param('id') id: string, @Query(new ZodPipe(checksQuery)) q: z.infer<typeof checksQuery>) {
    return this.services.checks(ctx, id, q.limit);
  }

  @Get(':id/metrics')
  @ZodQuery(metricsQuerySchema)
  metrics(@Org() ctx: OrgContext, @Param('id') id: string, @Query(new ZodPipe(metricsQuerySchema)) q: z.infer<typeof metricsQuerySchema>) {
    return this.services.metrics(ctx, id, q.hours);
  }

  @Post(':id/check')
  @HttpCode(202)
  checkNow(@Org() ctx: OrgContext, @Param('id') id: string) {
    return this.services.checkNow(ctx, id);
  }
}

@Controller('providers')
@ApiTags('services')
export class ProvidersController {
  constructor(@Inject(PRISMA) private readonly prisma: Db) {}

  @Get()
  async list() {
    const rows = await this.prisma.provider.findMany({ orderBy: { name: 'asc' } });
    return rows.map((p) => ({ slug: p.slug, name: p.name, homepage: p.homepage, lastPolledAt: p.lastPolledAt?.toISOString() ?? null }));
  }
}

@Module({ imports: [ProjectsModule], controllers: [ServicesController, ProvidersController], providers: [ServicesService, AuditService] })
export class ServicesModule {}
