import { Body, Controller, Delete, Get, HttpCode, Inject, Injectable, Module, NotFoundException, Param, Patch, Post, ConflictException } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { isUniqueViolation } from '@di/db';
import type { ProjectDto, ProjectRiskDto, RiskFactorDto } from '@di/shared-types';
import { createProjectSchema, updateProjectSchema, type CreateProjectInput } from '@di/validation';
import type { z } from 'zod';
import { Org, ZodBody, ZodPipe, type OrgContext } from '../../common/http.js';
import { PRISMA, QueueService, type Db } from '../../common/infra.module.js';
import { AuditService } from '../../common/security.js';
import { slugify, shortSuffix } from '../../common/util.js';

@Injectable()
export class ProjectsService {
  constructor(
    @Inject(PRISMA) private readonly prisma: Db,
    private readonly audit: AuditService,
    private readonly queues: QueueService,
  ) {}

  /** Throws 404 unless the project belongs to the organization. */
  async assertProject(orgId: string, projectId: string) {
    const p = await this.prisma.project.findFirst({ where: { id: projectId, organizationId: orgId }, select: { id: true, name: true } });
    if (!p) throw new NotFoundException('Project not found');
    return p;
  }

  async list(ctx: OrgContext): Promise<ProjectDto[]> {
    const projects = await this.prisma.project.findMany({
      where: { organizationId: ctx.orgId },
      orderBy: { name: 'asc' },
      include: {
        _count: {
          select: {
            repositories: { where: { removedAt: null } },
            dependencies: { where: { removedAt: null } },
            services: true,
            incidents: { where: { incident: { status: { not: 'RESOLVED' } } } },
          },
        },
      },
    });
    return projects.map((p) => this.toDto(p, p._count));
  }

  async get(ctx: OrgContext, id: string): Promise<ProjectDto> {
    const p = await this.prisma.project.findFirst({
      where: { id, organizationId: ctx.orgId },
      include: {
        _count: {
          select: {
            repositories: { where: { removedAt: null } },
            dependencies: { where: { removedAt: null } },
            services: true,
            incidents: { where: { incident: { status: { not: 'RESOLVED' } } } },
          },
        },
      },
    });
    if (!p) throw new NotFoundException('Project not found');
    return this.toDto(p, p._count);
  }

  async create(ctx: OrgContext, input: CreateProjectInput): Promise<ProjectDto> {
    const base = input.slug ?? slugify(input.name);
    for (let i = 0; i < 5; i++) {
      try {
        const p = await this.prisma.project.create({
          data: { organizationId: ctx.orgId, name: input.name, slug: i === 0 ? base : `${base}-${shortSuffix()}`, description: input.description ?? null },
        });
        await this.audit.record({ organizationId: ctx.orgId, actorId: ctx.userId, action: 'project.created', targetType: 'project', targetId: p.id, metadata: { name: p.name } });
        return this.toDto(p, { repositories: 0, dependencies: 0, services: 0, incidents: 0 });
      } catch (e) {
        if (!isUniqueViolation(e)) throw e;
        if (input.slug) throw new ConflictException('Project slug already exists');
      }
    }
    throw new ConflictException('Could not allocate a unique slug');
  }

  async update(ctx: OrgContext, id: string, input: z.infer<typeof updateProjectSchema>) {
    await this.assertProject(ctx.orgId, id);
    await this.prisma.project.update({ where: { id }, data: input });
    await this.audit.record({ organizationId: ctx.orgId, actorId: ctx.userId, action: 'project.updated', targetType: 'project', targetId: id, metadata: input });
    return this.get(ctx, id);
  }

  async remove(ctx: OrgContext, id: string) {
    const p = await this.assertProject(ctx.orgId, id);
    await this.prisma.project.delete({ where: { id } });
    await this.audit.record({ organizationId: ctx.orgId, actorId: ctx.userId, action: 'project.deleted', targetType: 'project', targetId: id, metadata: { name: p.name } });
    await this.queues.risk({ organizationId: ctx.orgId });
  }

  async risk(ctx: OrgContext, id: string): Promise<ProjectRiskDto & { history: { score: number; computedAt: string }[] }> {
    const p = await this.assertProject(ctx.orgId, id);
    const snaps = await this.prisma.riskSnapshot.findMany({ where: { projectId: id, organizationId: ctx.orgId }, orderBy: { computedAt: 'desc' }, take: 90 });
    const latest = snaps[0];
    return {
      projectId: id,
      projectName: p.name,
      score: latest?.score ?? 0,
      level: (latest?.level as ProjectRiskDto['level']) ?? 'LOW',
      factors: (latest?.factors as unknown as RiskFactorDto[]) ?? [],
      computedAt: latest?.computedAt.toISOString() ?? new Date(0).toISOString(),
      previousScore: snaps[1]?.score ?? null,
      history: snaps.reverse().map((s) => ({ score: s.score, computedAt: s.computedAt.toISOString() })),
    };
  }

  private toDto(
    p: { id: string; name: string; slug: string; description: string | null; createdAt: Date },
    c: { repositories: number; dependencies: number; services: number; incidents: number },
  ): ProjectDto {
    return {
      id: p.id,
      name: p.name,
      slug: p.slug,
      description: p.description,
      createdAt: p.createdAt.toISOString(),
      counts: { repositories: c.repositories, dependencies: c.dependencies, services: c.services, openIncidents: c.incidents },
    };
  }
}

@ApiTags('projects')
@Controller('orgs/:orgId/projects')
export class ProjectsController {
  constructor(private readonly projects: ProjectsService) {}

  @Get()
  list(@Org() ctx: OrgContext) {
    return this.projects.list(ctx);
  }

  @Post()
  @ZodBody(createProjectSchema)
  create(@Org() ctx: OrgContext, @Body(new ZodPipe(createProjectSchema)) body: CreateProjectInput) {
    return this.projects.create(ctx, body);
  }

  @Get(':id')
  get(@Org() ctx: OrgContext, @Param('id') id: string) {
    return this.projects.get(ctx, id);
  }

  @Get(':id/risk')
  risk(@Org() ctx: OrgContext, @Param('id') id: string) {
    return this.projects.risk(ctx, id);
  }

  @Patch(':id')
  @ZodBody(updateProjectSchema)
  update(@Org() ctx: OrgContext, @Param('id') id: string, @Body(new ZodPipe(updateProjectSchema)) body: z.infer<typeof updateProjectSchema>) {
    return this.projects.update(ctx, id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Org() ctx: OrgContext, @Param('id') id: string) {
    return this.projects.remove(ctx, id);
  }
}

@Module({ controllers: [ProjectsController], providers: [ProjectsService, AuditService], exports: [ProjectsService] })
export class ProjectsModule {}
