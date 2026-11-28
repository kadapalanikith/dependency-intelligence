import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { PrismaClient } from '@di/db';
import { createApp } from '../src/bootstrap.js';
import { loadApiEnv } from '../src/config/env.js';
import { PRISMA } from '../src/common/infra.module.js';

export interface TestContext {
  app: INestApplication;
  http: ReturnType<typeof request>;
  prisma: PrismaClient;
}

export async function createTestApp(): Promise<TestContext> {
  const app = await createApp(loadApiEnv(), { logger: false });
  await app.init();
  return { app, http: request(app.getHttpServer()), prisma: app.get(PRISMA) };
}

/** Truncate every application table (keeps migration history). */
export async function resetDb(prisma: PrismaClient) {
  const rows = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (rows.length) {
    await prisma.$executeRawUnsafe(`TRUNCATE ${rows.map((r) => `"${r.tablename}"`).join(', ')} RESTART IDENTITY CASCADE`);
  }
}

let counter = 0;
export async function signUp(ctx: TestContext, name = 'user') {
  const email = `${name}-${Date.now()}-${counter++}@example.com`;
  const password = 'a-long-test-password';
  const res = await ctx.http.post('/api/v1/auth/register').set('x-client', 'mobile').send({ email, password, name });
  if (res.status !== 201) throw new Error(`register failed: ${res.status} ${JSON.stringify(res.body)}`);
  return { email, password, token: res.body.accessToken as string, refreshToken: res.body.refreshToken as string, userId: res.body.user.id as string };
}

export const auth = (token: string) => ({ authorization: `Bearer ${token}` });

export async function createOrg(ctx: TestContext, token: string, name = 'Acme') {
  const res = await ctx.http.post('/api/v1/orgs').set(auth(token)).send({ name });
  if (res.status !== 201) throw new Error(`create org failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body as { id: string; slug: string };
}
