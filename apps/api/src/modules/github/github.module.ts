import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Headers,
  HttpCode,
  Inject,
  Injectable,
  Logger,
  Module,
  NotFoundException,
  Param,
  Post,
  Put,
  Req,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { isGitHubConfigured } from '@di/config';
import { isUniqueViolation, type Repository, type Scan } from '@di/db';
import { GitHubAppClient, randomToken, sha256, verifyGitHubSignature, type GitHubRepo } from '@di/engine';
import type { GitHubStatusDto, RepositoryDto, ScanDto } from '@di/shared-types';
import { linkRepositorySchema, z } from '@di/validation';
import { API_ENV, type ApiEnv } from '../../config/env.js';
import { Org, Public, RequireRole, ZodBody, ZodPipe, type AppRequest, type OrgContext } from '../../common/http.js';
import { PRISMA, QueueService, type Db } from '../../common/infra.module.js';
import { AuditService } from '../../common/security.js';
import { ProjectsModule, ProjectsService } from '../projects/projects.module.js';

const completeInstallSchema = z.strictObject({
  installationId: z.string().regex(/^\d{1,20}$/),
  state: z.string().min(20).max(200),
  /** OAuth code from the post-install redirect (App must request user authorization during installation). */
  code: z.string().min(1).max(200),
});

export const scanDto = (s: Scan): ScanDto => ({
  id: s.id,
  repositoryId: s.repositoryId,
  status: s.status,
  trigger: s.trigger,
  commitSha: s.commitSha,
  filesScanned: s.filesScanned,
  dependencyCount: s.dependencyCount,
  error: s.error,
  startedAt: s.startedAt?.toISOString() ?? null,
  finishedAt: s.finishedAt?.toISOString() ?? null,
  createdAt: s.createdAt.toISOString(),
});

const repoDto = (r: Repository & { scans: Scan[] }): RepositoryDto => ({
  id: r.id,
  fullName: r.fullName,
  defaultBranch: r.defaultBranch,
  private: r.private,
  htmlUrl: r.htmlUrl,
  projectId: r.projectId,
  lastScan: r.scans[0] ? scanDto(r.scans[0]) : null,
});

@Injectable()
export class GitHubService {
  private readonly logger = new Logger(GitHubService.name);
  private readonly client: GitHubAppClient | null;

  constructor(
    @Inject(PRISMA) private readonly prisma: Db,
    @Inject(API_ENV) private readonly env: ApiEnv,
    private readonly queues: QueueService,
    private readonly audit: AuditService,
    private readonly projects: ProjectsService,
  ) {
    this.client = isGitHubConfigured(env)
      ? new GitHubAppClient({ appId: env.GITHUB_APP_ID!, privateKeyPem: env.GITHUB_APP_PRIVATE_KEY!, clientId: env.GITHUB_CLIENT_ID, clientSecret: env.GITHUB_CLIENT_SECRET })
      : null;
  }

  private requireClient(): GitHubAppClient {
    if (!this.client) throw new ServiceUnavailableException('GitHub integration is not configured on this server');
    return this.client;
  }

  async status(ctx: OrgContext): Promise<GitHubStatusDto> {
    const installations = await this.prisma.gitHubInstallation.findMany({ where: { organizationId: ctx.orgId }, orderBy: { createdAt: 'asc' } });
    return {
      configured: !!this.client,
      appSlug: this.env.GITHUB_APP_SLUG ?? null,
      installations: installations.map((i) => ({ id: i.id, accountLogin: i.accountLogin, accountType: i.accountType, createdAt: i.createdAt.toISOString() })),
    };
  }

  /** CSRF-protected install: a single-use state bound to org + user, valid for 15 minutes. */
  async installUrl(ctx: OrgContext) {
    this.requireClient();
    const state = randomToken(24);
    await this.prisma.gitHubInstallState.create({
      data: { organizationId: ctx.orgId, userId: ctx.userId, stateHash: sha256(state), expiresAt: new Date(Date.now() + 15 * 60_000) },
    });
    return { url: `https://github.com/apps/${encodeURIComponent(this.env.GITHUB_APP_SLUG!)}/installations/new?state=${encodeURIComponent(state)}` };
  }

  async completeInstall(ctx: OrgContext, input: z.infer<typeof completeInstallSchema>) {
    const client = this.requireClient();
    const st = await this.prisma.gitHubInstallState.findUnique({ where: { stateHash: sha256(input.state) } });
    if (!st || st.organizationId !== ctx.orgId || st.userId !== ctx.userId || st.expiresAt < new Date()) {
      throw new BadRequestException('Invalid or expired installation state');
    }
    await this.prisma.gitHubInstallState.delete({ where: { id: st.id } });

    // installation_id in the redirect is user-controlled: prove the user can access it.
    const userToken = await client.exchangeOAuthCode(input.code).catch(() => {
      throw new BadRequestException('GitHub authorization failed');
    });
    const accessible = await client.userInstallationIds(userToken);
    if (!accessible.includes(input.installationId)) throw new ForbiddenException('You do not have access to this GitHub installation');

    const inst = await client.getInstallation(input.installationId);
    try {
      const row = await this.prisma.gitHubInstallation.create({
        data: { organizationId: ctx.orgId, installationId: BigInt(inst.id), accountLogin: inst.account.login, accountType: inst.account.type },
      });
      await this.audit.record({ organizationId: ctx.orgId, actorId: ctx.userId, action: 'github.installed', targetType: 'github_installation', targetId: row.id, metadata: { account: inst.account.login } });
    } catch (e) {
      if (isUniqueViolation(e)) throw new ConflictException('This GitHub installation is already connected to an organization');
      throw e;
    }
    await this.syncRepositories(ctx);
    return { ok: true as const };
  }

  async syncRepositories(ctx: OrgContext) {
    const client = this.requireClient();
    const installs = await this.prisma.gitHubInstallation.findMany({ where: { organizationId: ctx.orgId, suspendedAt: null } });
    let count = 0;
    for (const inst of installs) {
      const repos = await client.listInstallationRepos(String(inst.installationId));
      await this.upsertRepos(ctx.orgId, inst.id, repos);
      count += repos.length;
    }
    return { repositories: count };
  }

  private async upsertRepos(orgId: string, installationRowId: string, repos: GitHubRepo[]) {
    const seen: bigint[] = [];
    for (const r of repos) {
      seen.push(BigInt(r.id));
      await this.prisma.repository.upsert({
        where: { organizationId_githubId: { organizationId: orgId, githubId: BigInt(r.id) } },
        create: { organizationId: orgId, installationId: installationRowId, githubId: BigInt(r.id), fullName: r.full_name, defaultBranch: r.default_branch, private: r.private, htmlUrl: r.html_url, archived: r.archived },
        update: { installationId: installationRowId, fullName: r.full_name, defaultBranch: r.default_branch, private: r.private, htmlUrl: r.html_url, archived: r.archived, removedAt: null },
      });
    }
    await this.prisma.repository.updateMany({
      where: { organizationId: orgId, installationId: installationRowId, githubId: { notIn: seen }, removedAt: null },
      data: { removedAt: new Date() },
    });
  }

  async repositories(ctx: OrgContext): Promise<RepositoryDto[]> {
    const rows = await this.prisma.repository.findMany({
      where: { organizationId: ctx.orgId, removedAt: null },
      include: { scans: { orderBy: { createdAt: 'desc' }, take: 1 } },
      orderBy: { fullName: 'asc' },
    });
    return rows.map(repoDto);
  }

  private async repo(ctx: OrgContext, id: string) {
    const r = await this.prisma.repository.findFirst({ where: { id, organizationId: ctx.orgId, removedAt: null } });
    if (!r) throw new NotFoundException('Repository not found');
    return r;
  }

  async linkRepository(ctx: OrgContext, id: string, projectId: string | null) {
    const r = await this.repo(ctx, id);
    if (projectId) await this.projects.assertProject(ctx.orgId, projectId);
    // Moving a repo to another project: its scanned dependencies move with it on next scan.
    if (r.projectId && r.projectId !== projectId) {
      await this.prisma.projectDependency.updateMany({ where: { repositoryId: id, removedAt: null }, data: { removedAt: new Date() } });
    }
    await this.prisma.repository.update({ where: { id }, data: { projectId } });
    await this.audit.record({ organizationId: ctx.orgId, actorId: ctx.userId, action: 'repository.linked', targetType: 'repository', targetId: id, metadata: { projectId } });
    if (projectId) await this.createScan(ctx.orgId, id, 'INITIAL');
    const full = await this.prisma.repository.findUniqueOrThrow({ where: { id }, include: { scans: { orderBy: { createdAt: 'desc' }, take: 1 } } });
    return repoDto(full);
  }

  async scan(ctx: OrgContext, id: string) {
    const r = await this.repo(ctx, id);
    if (!r.projectId) throw new BadRequestException('Link the repository to a project before scanning');
    const active = await this.prisma.scan.findFirst({ where: { repositoryId: id, status: { in: ['QUEUED', 'RUNNING'] } } });
    if (active) return scanDto(active);
    return scanDto(await this.createScan(ctx.orgId, id, 'MANUAL'));
  }

  async createScan(orgId: string, repositoryId: string, trigger: 'MANUAL' | 'WEBHOOK' | 'INITIAL' | 'SCHEDULED', commitSha?: string) {
    const s = await this.prisma.scan.create({ data: { organizationId: orgId, repositoryId, trigger, commitSha: commitSha ?? null } });
    await this.queues.repoScan({ scanId: s.id });
    return s;
  }

  async scans(ctx: OrgContext, id: string) {
    await this.repo(ctx, id);
    const rows = await this.prisma.scan.findMany({ where: { repositoryId: id, organizationId: ctx.orgId }, orderBy: { createdAt: 'desc' }, take: 50 });
    return rows.map(scanDto);
  }

  async disconnect(ctx: OrgContext, id: string) {
    const inst = await this.prisma.gitHubInstallation.findFirst({ where: { id, organizationId: ctx.orgId } });
    if (!inst) throw new NotFoundException('Installation not found');
    // Cascade removes repositories, scans and scanned dependencies for this installation.
    await this.prisma.gitHubInstallation.delete({ where: { id } });
    await this.audit.record({ organizationId: ctx.orgId, actorId: ctx.userId, action: 'github.disconnected', targetType: 'github_installation', targetId: id, metadata: { account: inst.accountLogin } });
    await this.queues.risk({ organizationId: ctx.orgId });
  }

  // ---------------------------------------------------------------------------
  // Webhooks
  // ---------------------------------------------------------------------------

  async handleWebhook(event: string, deliveryId: string, payload: Record<string, unknown>) {
    try {
      await this.prisma.webhookDelivery.create({ data: { id: deliveryId, event } });
    } catch (e) {
      if (isUniqueViolation(e)) return { duplicate: true };
      throw e;
    }
    const installationId = (payload.installation as { id?: number } | undefined)?.id;
    if (!installationId) return { ignored: true };
    const inst = await this.prisma.gitHubInstallation.findUnique({ where: { installationId: BigInt(installationId) } });
    if (!inst) return { ignored: true }; // unknown installation: not connected to any org

    const action = payload.action as string | undefined;
    if (event === 'installation') {
      if (action === 'deleted') await this.prisma.gitHubInstallation.delete({ where: { id: inst.id } });
      else if (action === 'suspend') await this.prisma.gitHubInstallation.update({ where: { id: inst.id }, data: { suspendedAt: new Date() } });
      else if (action === 'unsuspend') await this.prisma.gitHubInstallation.update({ where: { id: inst.id }, data: { suspendedAt: null } });
    } else if (event === 'installation_repositories' && this.client) {
      const repos = await this.client.listInstallationRepos(String(installationId));
      await this.upsertRepos(inst.organizationId, inst.id, repos);
    } else if (event === 'push') {
      const repoId = (payload.repository as { id?: number; default_branch?: string } | undefined)?.id;
      const ref = payload.ref as string | undefined;
      const repo = repoId ? await this.prisma.repository.findFirst({ where: { organizationId: inst.organizationId, githubId: BigInt(repoId), removedAt: null } }) : null;
      if (repo?.projectId && ref === `refs/heads/${repo.defaultBranch}`) {
        await this.createScan(inst.organizationId, repo.id, 'WEBHOOK', (payload.after as string | undefined) ?? undefined);
      }
    }
    this.logger.log({ event, action, deliveryId }, 'GitHub webhook processed');
    return { ok: true };
  }
}

@ApiTags('github')
@Controller('orgs/:orgId')
export class GitHubController {
  constructor(private readonly gh: GitHubService) {}

  @Get('github')
  status(@Org() ctx: OrgContext) {
    return this.gh.status(ctx);
  }

  @Get('github/install-url')
  @RequireRole('ADMIN')
  installUrl(@Org() ctx: OrgContext) {
    return this.gh.installUrl(ctx);
  }

  @Post('github/installations')
  @RequireRole('ADMIN')
  @HttpCode(200)
  @ZodBody(completeInstallSchema)
  complete(@Org() ctx: OrgContext, @Body(new ZodPipe(completeInstallSchema)) body: z.infer<typeof completeInstallSchema>) {
    return this.gh.completeInstall(ctx, body);
  }

  @Delete('github/installations/:id')
  @RequireRole('ADMIN')
  @HttpCode(204)
  disconnect(@Org() ctx: OrgContext, @Param('id') id: string) {
    return this.gh.disconnect(ctx, id);
  }

  @Post('github/sync')
  @HttpCode(200)
  sync(@Org() ctx: OrgContext) {
    return this.gh.syncRepositories(ctx);
  }

  @Get('repositories')
  repositories(@Org() ctx: OrgContext) {
    return this.gh.repositories(ctx);
  }

  @Put('repositories/:id/project')
  @ZodBody(linkRepositorySchema)
  link(@Org() ctx: OrgContext, @Param('id') id: string, @Body(new ZodPipe(linkRepositorySchema)) body: z.infer<typeof linkRepositorySchema>) {
    return this.gh.linkRepository(ctx, id, body.projectId);
  }

  @Post('repositories/:id/scans')
  scan(@Org() ctx: OrgContext, @Param('id') id: string) {
    return this.gh.scan(ctx, id);
  }

  @Get('repositories/:id/scans')
  scans(@Org() ctx: OrgContext, @Param('id') id: string) {
    return this.gh.scans(ctx, id);
  }
}

@ApiTags('github')
@SkipThrottle()
@Controller('github/webhooks')
export class GitHubWebhookController {
  constructor(
    private readonly gh: GitHubService,
    @Inject(API_ENV) private readonly env: ApiEnv,
  ) {}

  /** Signature verified over the exact raw request bytes; deliveries are de-duplicated. */
  @Public()
  @Post()
  @HttpCode(202)
  async receive(
    @Req() req: AppRequest,
    @Headers('x-hub-signature-256') signature: string | undefined,
    @Headers('x-github-event') event: string | undefined,
    @Headers('x-github-delivery') delivery: string | undefined,
  ) {
    if (!this.env.GITHUB_WEBHOOK_SECRET) throw new ServiceUnavailableException('Webhooks are not configured');
    if (!req.rawBody || !verifyGitHubSignature(req.rawBody, signature, this.env.GITHUB_WEBHOOK_SECRET)) {
      throw new UnauthorizedException('Invalid webhook signature');
    }
    if (!event || !delivery || !/^[\w-]{1,100}$/.test(delivery)) throw new BadRequestException('Missing GitHub delivery headers');
    return this.gh.handleWebhook(event, delivery, req.body as Record<string, unknown>);
  }
}

@Module({ imports: [ProjectsModule], controllers: [GitHubController, GitHubWebhookController], providers: [GitHubService, AuditService] })
export class GitHubModule {}
