import { Module, type DynamicModule } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { LoggerModule } from 'nestjs-pino';
import type { Redis } from 'ioredis';
import { randomUUID } from 'node:crypto';
import type { ApiEnv } from './config/env.js';
import { ProblemFilter } from './common/http.js';
import { InfraModule, REDIS } from './common/infra.module.js';
import { AuditService, AuthGuard, OrgGuard, TokenService } from './common/security.js';
import { RedisThrottlerStorage } from './common/throttler-redis.js';
import { AuthController } from './modules/auth/auth.controller.js';
import { AuthService } from './modules/auth/auth.service.js';
import { HealthController } from './modules/health/health.controller.js';
import { OrganizationsController } from './modules/organizations/organizations.controller.js';
import { OrganizationsService } from './modules/organizations/organizations.service.js';
import { FEATURE_MODULES } from './modules/index.js';

@Module({})
export class AppModule {
  static forRoot(env: ApiEnv): DynamicModule {
    return {
      module: AppModule,
      imports: [
        InfraModule.forRoot(env),
        LoggerModule.forRoot({
          pinoHttp: {
            level: env.LOG_LEVEL,
            genReqId: (req) => (req.headers['x-request-id'] as string) || randomUUID(),
            redact: {
              paths: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]', '*.password', '*.refreshToken', '*.token'],
              censor: '[redacted]',
            },
            autoLogging: { ignore: (req) => req.url?.startsWith('/api/v1/health') ?? false },
            ...(env.NODE_ENV === 'development' ? { transport: { target: 'pino-pretty', options: { singleLine: true } } } : {}),
          },
        }),
        ThrottlerModule.forRootAsync({
          inject: [REDIS],
          useFactory: (redis: Redis) => ({
            throttlers: [{ name: 'default', ttl: 60_000, limit: 300 }],
            storage: new RedisThrottlerStorage(redis),
            skipIf: () => env.NODE_ENV === 'test',
          }),
        }),
        ...FEATURE_MODULES,
      ],
      controllers: [HealthController, AuthController, OrganizationsController],
      providers: [
        TokenService,
        AuditService,
        AuthService,
        OrganizationsService,
        // Order matters: rate limit → authenticate → tenant membership.
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        { provide: APP_GUARD, useClass: AuthGuard },
        { provide: APP_GUARD, useClass: OrgGuard },
        { provide: APP_FILTER, useClass: ProblemFilter },
      ],
      exports: [TokenService, AuditService],
    };
  }
}
