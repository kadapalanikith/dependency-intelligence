import { Queue, type JobsOptions } from 'bullmq';
import { Redis } from 'ioredis';
import pino, { type Logger } from 'pino';
import { createPrismaClient, type PrismaClient } from '@di/db';
import type { WorkerEnv } from '@di/config';
import {
  QUEUES,
  type CorrelationJob,
  type HealthCheckJob,
  type NotificationJob,
  type PackageMetadataJob,
  type QueueName,
  type RiskJob,
  type VulnSyncJob,
} from '@di/shared-types';

export interface WorkerContext {
  env: WorkerEnv;
  prisma: PrismaClient;
  redis: Redis;
  log: Logger;
  enqueue: {
    healthCheck(d: HealthCheckJob, o?: JobsOptions): Promise<unknown>;
    vulnSync(d: VulnSyncJob): Promise<unknown>;
    packageMetadata(d: PackageMetadataJob): Promise<unknown>;
    correlation(d: CorrelationJob): Promise<unknown>;
    risk(d: RiskJob): Promise<unknown>;
    notify(d: NotificationJob): Promise<unknown>;
  };
  queue(name: QueueName): Queue;
  close(): Promise<void>;
}

export const DEFAULT_JOB: JobsOptions = {
  attempts: 5,
  backoff: { type: 'exponential', delay: 5_000 },
  removeOnComplete: { age: 24 * 3600, count: 1000 },
  removeOnFail: { age: 7 * 24 * 3600 },
};

/**
 * Debounce risk recomputation per organization: triggers within the window collapse into one
 * job; a trigger after the window (even while a job runs) always schedules a fresh run.
 * (A fixed jobId would be silently ignored while the completed job is retained.)
 */
export const RISK_DEBOUNCE = (orgId: string): JobsOptions => ({
  delay: 3000,
  deduplication: { id: `risk-${orgId}`, ttl: 3000, extend: true, replace: true },
});

export function createContext(env: WorkerEnv, opts: { log?: Logger } = {}): WorkerContext {
  const log =
    opts.log ??
    pino({
      level: env.LOG_LEVEL,
      redact: ['*.token', '*.authorization', '*.password'],
      ...(env.NODE_ENV === 'development' ? { transport: { target: 'pino-pretty', options: { singleLine: true } } } : {}),
    });
  const redis = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });
  const prisma = createPrismaClient({ databaseUrl: env.DATABASE_URL, maxConnections: Math.max(5, env.WORKER_CONCURRENCY + 2) });
  const queues = new Map<QueueName, Queue>();
  const queue = (name: QueueName) => {
    let q = queues.get(name);
    if (!q) {
      q = new Queue(name, { connection: redis, defaultJobOptions: DEFAULT_JOB });
      queues.set(name, q);
    }
    return q;
  };
  return {
    env,
    prisma,
    redis,
    log,
    queue,
    enqueue: {
      healthCheck: (d, o) => queue(QUEUES.healthCheck).add('check', d, { attempts: 1, ...o }),
      vulnSync: (d) => queue(QUEUES.vulnSync).add('sync', d),
      packageMetadata: (d) => queue(QUEUES.packageMetadata).add('metadata', d),
      correlation: (d) => queue(QUEUES.correlation).add(d.type, d),
      risk: (d) => queue(QUEUES.risk).add('compute', { organizationId: d.organizationId }, RISK_DEBOUNCE(d.organizationId)),
      notify: (d) => queue(QUEUES.notifications).add(d.event, d),
    },
    async close() {
      await Promise.allSettled([...queues.values()].map((q) => q.close()));
      await prisma.$disconnect();
      redis.disconnect();
    },
  };
}

/** Fetch with timeout for fixed, trusted intelligence sources (OSV, registries, status pages). */
export async function fetchJson<T>(url: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<T> {
  const res = await fetch(url, {
    ...init,
    signal: AbortSignal.timeout(init.timeoutMs ?? 20_000),
    headers: { 'user-agent': 'DependencyIntelligence/1.0', accept: 'application/json', ...(init.headers ?? {}) },
  });
  if (!res.ok) throw Object.assign(new Error(`${init.method ?? 'GET'} ${url} → HTTP ${res.status}`), { status: res.status });
  return (await res.json()) as T;
}
