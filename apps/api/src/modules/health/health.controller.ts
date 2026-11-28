import { Controller, Get, Inject, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import type { Response } from 'express';
import { Public } from '../../common/http.js';
import { PRISMA, QueueService, type Db } from '../../common/infra.module.js';

@ApiTags('health')
@SkipThrottle()
@Controller('health')
export class HealthController {
  constructor(
    @Inject(PRISMA) private readonly prisma: Db,
    private readonly queues: QueueService,
  ) {}

  /** Liveness: the process is running. */
  @Public()
  @Get('live')
  live() {
    return { status: 'ok' };
  }

  /** Readiness: dependencies reachable. Returns 503 if any check fails. */
  @Public()
  @Get()
  async ready(@Res({ passthrough: true }) res: Response) {
    const check = async (fn: () => Promise<unknown>) => {
      const t = performance.now();
      try {
        await fn();
        return { status: 'up' as const, latencyMs: Math.round(performance.now() - t) };
      } catch (e) {
        return { status: 'down' as const, error: (e as Error).message.slice(0, 200) };
      }
    };
    const [database, redis] = await Promise.all([
      check(() => this.prisma.$queryRaw`SELECT 1`),
      check(async () => {
        if (!(await this.queues.ping())) throw new Error('no PONG');
      }),
    ]);
    const ok = database.status === 'up' && redis.status === 'up';
    res.status(ok ? 200 : 503);
    return { status: ok ? 'ok' : 'degraded', checks: { database, redis } };
  }
}
