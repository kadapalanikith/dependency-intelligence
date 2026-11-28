import type { Job } from 'bullmq';
import { extractDependencies, GitHubAppClient, isSupportedManifest, type ManifestFile } from '@di/engine';
import type { RepoScanJob } from '@di/shared-types';
import type { WorkerContext } from '../context.js';

const MAX_FILES = 200;
const MAX_FILE_BYTES = 8 * 1024 * 1024;

let client: GitHubAppClient | null | undefined;
function github(ctx: WorkerContext): GitHubAppClient | null {
  if (client === undefined) {
    client =
      ctx.env.GITHUB_APP_ID && ctx.env.GITHUB_APP_PRIVATE_KEY
        ? new GitHubAppClient({ appId: ctx.env.GITHUB_APP_ID, privateKeyPem: ctx.env.GITHUB_APP_PRIVATE_KEY })
        : null;
  }
  return client;
}

/** Abstraction over the file source so scans can be tested without GitHub. */
export interface RepoSource {
  resolveCommit(): Promise<string>;
  listFiles(sha: string): Promise<{ path: string; sha: string; size?: number; truncated?: boolean }[]>;
  readFile(blobSha: string): Promise<string>;
}

export function githubSource(ctx: WorkerContext, installationId: string, fullName: string, ref: string, commitSha?: string | null): RepoSource {
  const gh = github(ctx);
  if (!gh) throw new Error('GitHub integration is not configured on the worker');
  return {
    resolveCommit: async () => commitSha || (await gh.getCommitSha(installationId, fullName, ref)),
    listFiles: async (sha) => (await gh.listTree(installationId, fullName, sha)).filter((t) => t.type === 'blob'),
    readFile: (blobSha) => gh.getBlob(installationId, fullName, blobSha),
  };
}

/**
 * Scan a repository: only supported manifest/lockfile paths are downloaded (never the whole
 * repository) and their contents are discarded after parsing — only extracted dependency
 * records are stored, tagged with the scan id for provenance.
 */
export async function runRepoScan(ctx: WorkerContext, data: RepoScanJob, job?: Pick<Job, 'attemptsMade' | 'opts'>, sourceOverride?: RepoSource) {
  const scan = await ctx.prisma.scan.findUnique({
    where: { id: data.scanId },
    include: { repository: { include: { installation: true } } },
  });
  if (!scan) return { skipped: 'scan not found' };
  const repo = scan.repository;
  if (!repo.projectId || repo.removedAt) {
    await ctx.prisma.scan.update({ where: { id: scan.id }, data: { status: 'FAILED', error: 'Repository is not linked to a project', finishedAt: new Date() } });
    return { skipped: 'not linked' };
  }
  await ctx.prisma.scan.update({ where: { id: scan.id }, data: { status: 'RUNNING', startedAt: new Date(), error: null } });

  try {
    const source = sourceOverride ?? githubSource(ctx, String(repo.installation.installationId), repo.fullName, repo.defaultBranch, scan.commitSha);
    const sha = await source.resolveCommit();
    const tree = await source.listFiles(sha);
    const candidates = tree.filter((t) => isSupportedManifest(t.path) && (t.size ?? 0) <= MAX_FILE_BYTES).slice(0, MAX_FILES);
    const files: ManifestFile[] = [];
    for (const f of candidates) files.push({ path: f.path, content: await source.readFile(f.sha) });

    const result = extractDependencies(files);
    const parseErrors = [...result.errors];
    if (tree.some((t) => t.truncated)) parseErrors.push({ path: '(tree)', message: 'Repository tree was truncated by GitHub; some manifests may be missing' });

    const now = new Date();
    const packageIds = new Set<string>();
    await ctx.prisma.$transaction(
      async (tx) => {
        const existing = await tx.projectDependency.findMany({ where: { repositoryId: repo.id, source: 'SCAN', removedAt: null } });
        const byKey = new Map(existing.map((e) => [`${e.packageId}|${e.version ?? ''}|${e.manifestPath ?? ''}`, e]));
        const seen = new Set<string>();
        for (const d of result.dependencies) {
          const pkg = await tx.package.upsert({
            where: { ecosystem_name: { ecosystem: d.ecosystem, name: d.name } },
            create: { ecosystem: d.ecosystem, name: d.name },
            update: {},
            select: { id: true },
          });
          packageIds.add(pkg.id);
          const key = `${pkg.id}|${d.version ?? ''}|${d.manifestPath}`;
          if (seen.has(key)) continue;
          seen.add(key);
          const fields = { scanId: scan.id, declaredConstraint: d.constraint, direct: d.direct, dev: d.dev, lastSeenAt: now, projectId: repo.projectId! };
          const prev = byKey.get(key);
          if (prev) await tx.projectDependency.update({ where: { id: prev.id }, data: fields });
          else {
            await tx.projectDependency.create({
              data: { ...fields, organizationId: scan.organizationId, packageId: pkg.id, repositoryId: repo.id, version: d.version, manifestPath: d.manifestPath, source: 'SCAN', firstSeenAt: now },
            });
          }
        }
        const gone = existing.filter((e) => !seen.has(`${e.packageId}|${e.version ?? ''}|${e.manifestPath ?? ''}`)).map((e) => e.id);
        if (gone.length) {
          await tx.projectDependency.updateMany({ where: { id: { in: gone } }, data: { removedAt: now } });
          await tx.finding.updateMany({ where: { dependencyId: { in: gone }, resolvedAt: null }, data: { resolvedAt: now } });
        }
        await tx.scan.update({
          where: { id: scan.id },
          data: { status: 'SUCCEEDED', commitSha: sha, filesScanned: result.filesUsed, dependencyCount: seen.size, parseErrors, finishedAt: new Date() },
        });
      },
      { timeout: 120_000, maxWait: 10_000 },
    );

    if (packageIds.size) {
      await ctx.enqueue.vulnSync({ packageIds: [...packageIds] });
      await ctx.enqueue.packageMetadata({ packageIds: [...packageIds] });
    }
    await ctx.enqueue.risk({ organizationId: scan.organizationId, projectIds: [repo.projectId] });
    ctx.log.info({ scanId: scan.id, repo: repo.fullName, files: result.filesUsed.length, deps: result.dependencies.length }, 'scan succeeded');
    return { files: result.filesUsed.length, dependencies: result.dependencies.length };
  } catch (e) {
    const final = !job || job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
    const message = (e as Error).message.slice(0, 500);
    await ctx.prisma.scan.update({
      where: { id: scan.id },
      data: final ? { status: 'FAILED', error: message, finishedAt: new Date() } : { status: 'QUEUED', error: `Retrying: ${message}` },
    });
    throw e;
  }
}
