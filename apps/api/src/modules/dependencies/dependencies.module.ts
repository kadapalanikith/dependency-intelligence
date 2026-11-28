import { BadRequestException, Body, ConflictException, Controller, Delete, Get, HttpCode, Inject, Injectable, Module, NotFoundException, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Prisma } from '@di/db';
import { isValidVersion, normalizePyPIName } from '@di/engine';
import { SEVERITY_RANK, type DependencyDto, type Paginated, type Severity, type VulnerabilityFindingDto } from '@di/shared-types';
import {
  createManualDependencySchema,
  dependencyListQuerySchema,
  updateManualDependencySchema,
  type CreateManualDependencyInput,
  type DependencyListQuery,
} from '@di/validation';
import type { z } from 'zod';
import { Org, ZodBody, ZodPipe, ZodQuery, type OrgContext } from '../../common/http.js';
import { PRISMA, QueueService, type Db } from '../../common/infra.module.js';
import { AuditService } from '../../common/security.js';
import { ProjectsModule, ProjectsService } from '../projects/projects.module.js';
import { advisoryDto } from '../vulnerabilities/advisory-dto.js';

const depInclude = {
  package: true,
  project: { select: { name: true } },
  repository: { select: { fullName: true } },
  findings: { where: { resolvedAt: null }, select: { advisory: { select: { severity: true } } } },
} satisfies Prisma.ProjectDependencyInclude;

type DepRow = Prisma.ProjectDependencyGetPayload<{ include: typeof depInclude }>;

export function dependencyDto(d: DepRow): DependencyDto {
  const severities = d.findings.map((f) => f.advisory.severity as Severity);
  const max = severities.length ? severities.reduce((a, b) => (SEVERITY_RANK[b] > SEVERITY_RANK[a] ? b : a)) : null;
  return {
    id: d.id,
    projectId: d.projectId,
    projectName: d.project.name,
    ecosystem: d.package.ecosystem,
    name: d.package.name,
    installedVersion: d.version,
    declaredConstraint: d.declaredConstraint,
    direct: d.direct,
    source: d.source,
    manifestPath: d.manifestPath,
    repositoryFullName: d.repository?.fullName ?? null,
    scanId: d.scanId,
    latestVersion: d.package.latestVersion,
    deprecated: d.package.deprecated,
    vulnerabilityCount: d.findings.length,
    maxSeverity: max,
    updatedAt: d.updatedAt.toISOString(),
  };
}

@Injectable()
export class DependenciesService {
  constructor(
    @Inject(PRISMA) private readonly prisma: Db,
    private readonly projects: ProjectsService,
    private readonly queues: QueueService,
    private readonly audit: AuditService,
  ) {}

  async list(ctx: OrgContext, q: DependencyListQuery): Promise<Paginated<DependencyDto>> {
    const where: Prisma.ProjectDependencyWhereInput = {
      organizationId: ctx.orgId,
      removedAt: null,
      ...(q.projectId ? { projectId: q.projectId } : {}),
      ...(q.source ? { source: q.source } : {}),
      ...(q.direct ? { direct: q.direct === 'true' } : {}),
      ...(q.vulnerable === 'true' ? { findings: { some: { resolvedAt: null } } } : {}),
      ...(q.vulnerable === 'false' ? { findings: { none: { resolvedAt: null } } } : {}),
      package: {
        ...(q.ecosystem ? { ecosystem: q.ecosystem } : {}),
        ...(q.q ? { name: { contains: q.q, mode: 'insensitive' as const } } : {}),
      },
    };
    const dir = q.order;
    const orderBy: Prisma.ProjectDependencyOrderByWithRelationInput[] =
      q.sort === 'version'
        ? [{ version: dir }]
        : q.sort === 'updatedAt'
          ? [{ updatedAt: dir }]
          : q.sort === 'project'
            ? [{ project: { name: dir } }, { package: { name: 'asc' } }]
            : q.sort === 'vulnerabilities'
              ? [{ findings: { _count: dir } }, { package: { name: 'asc' } }]
              : [{ package: { name: dir } }, { version: 'asc' }];
    const [rows, total] = await Promise.all([
      this.prisma.projectDependency.findMany({ where, include: depInclude, orderBy, skip: (q.page - 1) * q.pageSize, take: q.pageSize }),
      this.prisma.projectDependency.count({ where }),
    ]);
    return { items: rows.map(dependencyDto), total, page: q.page, pageSize: q.pageSize };
  }

  async get(ctx: OrgContext, id: string) {
    const d = await this.prisma.projectDependency.findFirst({ where: { id, organizationId: ctx.orgId }, include: depInclude });
    if (!d) throw new NotFoundException('Dependency not found');
    const findings = await this.prisma.finding.findMany({
      where: { dependencyId: id, organizationId: ctx.orgId, resolvedAt: null },
      include: { advisory: { include: { affected: true } } },
    });
    const others = await this.prisma.projectDependency.findMany({
      where: { organizationId: ctx.orgId, packageId: d.packageId, removedAt: null, NOT: { id } },
      select: { version: true, project: { select: { id: true, name: true } } },
      take: 50,
    });
    const items: VulnerabilityFindingDto[] = findings.map((f) => {
      const aff = f.advisory.affected.find((a) => a.packageName === d.package.name && a.ecosystem === d.package.ecosystem);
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
    });
    return { ...dependencyDto(d), findings: items, otherProjects: others.map((o) => ({ id: o.project.id, name: o.project.name, version: o.version })) };
  }

  async createManual(ctx: OrgContext, input: CreateManualDependencyInput): Promise<DependencyDto> {
    await this.projects.assertProject(ctx.orgId, input.projectId);
    const name = input.ecosystem === 'PyPI' ? normalizePyPIName(input.name) : input.name;
    if (input.installedVersion && !isValidVersion(input.ecosystem, input.installedVersion)) {
      throw new BadRequestException(`"${input.installedVersion}" is not a valid ${input.ecosystem} version`);
    }
    const pkg = await this.prisma.package.upsert({
      where: { ecosystem_name: { ecosystem: input.ecosystem, name } },
      create: { ecosystem: input.ecosystem, name },
      update: {},
    });
    const dup = await this.prisma.projectDependency.findFirst({
      where: { projectId: input.projectId, packageId: pkg.id, source: 'MANUAL', removedAt: null, version: input.installedVersion ?? null },
    });
    if (dup) throw new ConflictException('This dependency is already registered for the project');
    const d = await this.prisma.projectDependency.create({
      data: {
        organizationId: ctx.orgId,
        projectId: input.projectId,
        packageId: pkg.id,
        version: input.installedVersion ?? null,
        declaredConstraint: input.declaredConstraint ?? null,
        direct: true,
        source: 'MANUAL',
      },
      include: depInclude,
    });
    await this.audit.record({ organizationId: ctx.orgId, actorId: ctx.userId, action: 'dependency.created', targetType: 'dependency', targetId: d.id, metadata: { ecosystem: input.ecosystem, name, version: input.installedVersion } });
    await Promise.all([this.queues.vulnSync({ packageIds: [pkg.id] }), this.queues.packageMetadata({ packageIds: [pkg.id] })]);
    return dependencyDto(d);
  }

  private async manualOnly(ctx: OrgContext, id: string) {
    const d = await this.prisma.projectDependency.findFirst({ where: { id, organizationId: ctx.orgId, removedAt: null }, include: { package: true } });
    if (!d) throw new NotFoundException('Dependency not found');
    if (d.source !== 'MANUAL') throw new ConflictException('Scanned dependencies are managed by repository scans and cannot be edited');
    return d;
  }

  async updateManual(ctx: OrgContext, id: string, input: z.infer<typeof updateManualDependencySchema>) {
    const d = await this.manualOnly(ctx, id);
    if (input.installedVersion && !isValidVersion(d.package.ecosystem, input.installedVersion)) {
      throw new BadRequestException(`"${input.installedVersion}" is not a valid ${d.package.ecosystem} version`);
    }
    const updated = await this.prisma.projectDependency.update({
      where: { id },
      data: {
        ...(input.installedVersion !== undefined ? { version: input.installedVersion } : {}),
        ...(input.declaredConstraint !== undefined ? { declaredConstraint: input.declaredConstraint } : {}),
      },
      include: depInclude,
    });
    // Version changed: findings for the old version are no longer valid until re-matched.
    if (input.installedVersion !== undefined && input.installedVersion !== d.version) {
      await this.prisma.finding.updateMany({ where: { dependencyId: id, resolvedAt: null }, data: { resolvedAt: new Date() } });
      await this.queues.vulnSync({ packageIds: [d.packageId] });
    }
    await this.audit.record({ organizationId: ctx.orgId, actorId: ctx.userId, action: 'dependency.updated', targetType: 'dependency', targetId: id, metadata: input });
    return dependencyDto(updated);
  }

  async removeManual(ctx: OrgContext, id: string) {
    const d = await this.manualOnly(ctx, id);
    await this.prisma.projectDependency.delete({ where: { id } });
    await this.audit.record({ organizationId: ctx.orgId, actorId: ctx.userId, action: 'dependency.deleted', targetType: 'dependency', targetId: id, metadata: { name: d.package.name } });
    await this.queues.risk({ organizationId: ctx.orgId, projectIds: [d.projectId] });
  }
}

@ApiTags('dependencies')
@Controller('orgs/:orgId/dependencies')
export class DependenciesController {
  constructor(private readonly deps: DependenciesService) {}

  @Get()
  @ZodQuery(dependencyListQuerySchema)
  list(@Org() ctx: OrgContext, @Query(new ZodPipe(dependencyListQuerySchema)) q: DependencyListQuery) {
    return this.deps.list(ctx, q);
  }

  @Get(':id')
  get(@Org() ctx: OrgContext, @Param('id') id: string) {
    return this.deps.get(ctx, id);
  }

  @Post()
  @ZodBody(createManualDependencySchema)
  create(@Org() ctx: OrgContext, @Body(new ZodPipe(createManualDependencySchema)) body: CreateManualDependencyInput) {
    return this.deps.createManual(ctx, body);
  }

  @Patch(':id')
  @ZodBody(updateManualDependencySchema)
  update(@Org() ctx: OrgContext, @Param('id') id: string, @Body(new ZodPipe(updateManualDependencySchema)) body: z.infer<typeof updateManualDependencySchema>) {
    return this.deps.updateManual(ctx, id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Org() ctx: OrgContext, @Param('id') id: string) {
    return this.deps.removeManual(ctx, id);
  }
}

@Module({ imports: [ProjectsModule], controllers: [DependenciesController], providers: [DependenciesService, AuditService] })
export class DependenciesModule {}
