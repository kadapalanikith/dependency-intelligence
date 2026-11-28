import http from 'node:http';
import { Worker, type Job, type Processor } from 'bullmq';
import type { WorkerEnv } from '@di/config';
import { QUEUES, type QueueName } from '@di/shared-types';
import { createContext, type WorkerContext } from './context.js';
import { runCorrelation } from './processors/correlation.js';
import { enqueueDueChecks, pruneObservations, runHealthCheck } from './processors/health.js';
import { runPackageMetadata, runProviderStatus } from './processors/intel.js';
import { createChannels, runNotification, runTransactionalEmail, type Channels } from './processors/notifications.js';
import { runRisk, runRiskForAll } from './processors/risk.js';
import { runRepoScan } from './processors/scan.js';
import { runVulnSync } from './processors/vulns.js';

export function processors(ctx: WorkerContext, channels: Channels): Record<QueueName, Processor> {
  return {
    [QUEUES.healthCheck]: async (job: Job) => {
      if (job.name === 'tick') return { enqueued: await enqueueDueChecks(ctx) };
      if (job.name === 'prune') return { deleted: await pruneObservations(ctx) };
      return runHealthCheck(ctx, job.data);
    },
    [QUEUES.repoScan]: (job: Job) => runRepoScan(ctx, job.data, job),
    [QUEUES.vulnSync]: (job: Job) => runVulnSync(ctx, job.data),
    [QUEUES.packageMetadata]: (job: Job) => runPackageMetadata(ctx, job.data),
    [QUEUES.providerStatus]: (job: Job) => runProviderStatus(ctx, job.data),
    [QUEUES.correlation]: (job: Job) => runCorrelation(ctx, job.data),
    [QUEUES.risk]: (job: Job) => (job.name === 'all' ? runRiskForAll(ctx) : runRisk(ctx, job.data)),
    [QUEUES.notifications]: (job: Job) => (job.name === 'transactional' ? runTransactionalEmail(ctx, job.data, channels) : runNotification(ctx, job.data, channels)),
  };
}

const CONCURRENCY: Partial<Record<QueueName, number>> = {
  [QUEUES.repoScan]: 2,
  [QUEUES.vulnSync]: 1,
  [QUEUES.packageMetadata]: 1,
  [QUEUES.providerStatus]: 1,
  [QUEUES.risk]: 2,
};

/** Repeatable schedules, upserted idempotently on every start (safe with multiple replicas). */
export async function installSchedules(ctx: WorkerContext) {
  const e = ctx.env;
  const s = (queue: QueueName, id: string, everyMs: number, name: string, data: object = {}) =>
    ctx.queue(queue).upsertJobScheduler(id, { every: everyMs }, { name, data, opts: { attempts: 1, removeOnComplete: 100, removeOnFail: 100 } });
  await s(QUEUES.healthCheck, 'monitor-tick', 30_000, 'tick');
  await s(QUEUES.healthCheck, 'prune-observations', 24 * 3600_000, 'prune');
  await s(QUEUES.vulnSync, 'vuln-sync', e.VULN_SYNC_INTERVAL_MINUTES * 60_000, 'sync');
  await s(QUEUES.packageMetadata, 'package-metadata', e.PACKAGE_METADATA_INTERVAL_HOURS * 3600_000, 'metadata');
  await s(QUEUES.providerStatus, 'provider-status', e.PROVIDER_STATUS_INTERVAL_MINUTES * 60_000, 'poll');
  await s(QUEUES.risk, 'risk-daily', 24 * 3600_000, 'all');
}

export async function startWorker(env: WorkerEnv) {
  const ctx = createContext(env);
  const channels = createChannels(ctx);
  const procs = processors(ctx, channels);
  const workers = (Object.keys(procs) as QueueName[]).map((name) => {
    const w = new Worker(name, procs[name], {
      connection: ctx.redis.duplicate(),
      concurrency: CONCURRENCY[name] ?? env.WORKER_CONCURRENCY,
      // Jobs from a crashed worker are detected as stalled and retried.
      stalledInterval: 30_000,
      maxStalledCount: 2,
    });
    w.on('failed', (job, err) => ctx.log.warn({ queue: name, jobId: job?.id, attempts: job?.attemptsMade, err: err.message }, 'job failed'));
    w.on('error', (err) => ctx.log.error({ queue: name, err: err.message }, 'worker error'));
    return w;
  });
  if (env.SCHEDULERS_ENABLED) await installSchedules(ctx);
  if (!channels.emailConfigured) ctx.log.warn('SMTP_URL not set: email notifications will be recorded as SKIPPED');
  if (!env.GITHUB_APP_ID) ctx.log.warn('GitHub App not configured: repository scans will fail with a clear error');

  const server = http.createServer(async (req, res) => {
    if (req.url !== '/health') return void res.writeHead(404).end();
    const [db, redis] = await Promise.allSettled([ctx.prisma.$queryRaw`SELECT 1`, ctx.redis.ping()]);
    const ok = db.status === 'fulfilled' && redis.status === 'fulfilled' && workers.every((w) => w.isRunning());
    res.writeHead(ok ? 200 : 503, { 'content-type': 'application/json' }).end(
      JSON.stringify({ status: ok ? 'ok' : 'degraded', database: db.status === 'fulfilled' ? 'up' : 'down', redis: redis.status === 'fulfilled' ? 'up' : 'down', workers: workers.length }),
    );
  });
  server.listen(env.WORKER_HEALTH_PORT);
  ctx.log.info({ queues: workers.length, healthPort: env.WORKER_HEALTH_PORT }, 'worker started');

  let closing = false;
  const shutdown = async (signal: string) => {
    if (closing) return;
    closing = true;
    ctx.log.info({ signal }, 'shutting down: waiting for active jobs');
    server.close();
    await Promise.allSettled(workers.map((w) => w.close()));
    await ctx.close();
    process.exit(0);
  };
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
  return { ctx, workers, server, shutdown };
}
