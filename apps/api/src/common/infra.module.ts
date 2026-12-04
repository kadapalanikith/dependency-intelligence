import { Global, Inject, Injectable, Module, type OnApplicationShutdown, type DynamicModule } from '@nestjs/common';
import { Queue, type JobsOptions } from 'bullmq';
import { Redis } from 'ioredis';
import { createPrismaClient, type PrismaClient } from '@di/db';
import {
  QUEUES,
  type CorrelationJob,
  type HealthCheckJob,
  type NotificationJob,
  type PackageMetadataJob,
  type QueueName,
  type RepoScanJob,
  type RiskJob,
  type TransactionalEmailJob,
  type VulnSyncJob,
} from '@di/shared-types';
import { API_ENV, type ApiEnv } from '../config/env.js';

export const PRISMA = Symbol('PRISMA');
export const REDIS = Symbol('REDIS');
export type Db = PrismaClient;

const DEFAULT_JOB: JobsOptions = {
  attempts: 5,
  backoff: { type: 'exponential', delay: 5_000 },
  removeOnComplete: { age: 24 * 3600, count: 1000 },
  removeOnFail: { age: 7 * 24 * 3600 },
};

/** Producer side of the BullMQ queues. The worker app owns consumers and schedules. */
@Injectable()
export class QueueService implements OnApplicationShutdown {
  private readonly queues = new Map<QueueName, Queue>();

  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  private queue(name: QueueName): Queue {
    let q = this.queues.get(name);
    if (!q) {
      q = new Queue(name, { connection: this.redis, defaultJobOptions: DEFAULT_JOB });
      this.queues.set(name, q);
    }
    return q;
  }

  /** Job ids make enqueueing idempotent (BullMQ ignores duplicates with the same id). */
  healthCheck(data: HealthCheckJob, opts: JobsOptions = {}) {
    return this.queue(QUEUES.healthCheck).add('check', data, { attempts: 1, ...opts });
  }
  repoScan(data: RepoScanJob) {
    return this.queue(QUEUES.repoScan).add('scan', data, { jobId: `scan-${data.scanId}`, attempts: 3 });
  }
  vulnSync(data: VulnSyncJob) {
    return this.queue(QUEUES.vulnSync).add('sync', data);
  }
  packageMetadata(data: PackageMetadataJob) {
    return this.queue(QUEUES.packageMetadata).add('metadata', data);
  }
  correlation(data: CorrelationJob) {
    return this.queue(QUEUES.correlation).add(data.type, data);
  }
  risk(data: RiskJob) {
    // Debounced per org (see worker RISK_DEBOUNCE); always recomputes the whole org.
    return this.queue(QUEUES.risk).add('compute', { organizationId: data.organizationId }, {
      delay: 3000,
      deduplication: { id: `risk-${data.organizationId}`, ttl: 3000, extend: true, replace: true },
    });
  }
  notify(data: NotificationJob) {
    return this.queue(QUEUES.notifications).add(data.event, data);
  }

  email(data: TransactionalEmailJob) {
    return this.queue(QUEUES.notifications).add('transactional', data, {
      backoff: { type: 'exponential', delay: 10_000 },
      // These bodies carry single-use links, so they do not linger in Redis.
      removeOnComplete: true,
      removeOnFail: { age: 3600 },
    });
  }

  async ping(): Promise<boolean> {
    return (await this.redis.ping()) === 'PONG';
  }

  async onApplicationShutdown() {
    await Promise.allSettled([...this.queues.values()].map((q) => q.close()));
  }
}

@Injectable()
class InfraLifecycle implements OnApplicationShutdown {
  constructor(
    @Inject(PRISMA) private readonly prisma: Db,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}
  async onApplicationShutdown() {
    await this.prisma.$disconnect();
    this.redis.disconnect();
  }
}

@Global()
@Module({})
export class InfraModule {
  static forRoot(env: ApiEnv): DynamicModule {
    return {
      module: InfraModule,
      providers: [
        { provide: API_ENV, useValue: env },
        { provide: PRISMA, useFactory: () => createPrismaClient({ databaseUrl: env.DATABASE_URL }) },
        {
          provide: REDIS,
          useFactory: () => new Redis(env.REDIS_URL, { maxRetriesPerRequest: null, enableReadyCheck: true, lazyConnect: false }),
        },
        QueueService,
        InfraLifecycle,
      ],
      exports: [API_ENV, PRISMA, REDIS, QueueService],
    };
  }
}
