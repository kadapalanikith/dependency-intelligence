import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { Queue, QueueEvents, Worker } from 'bullmq';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { loadEnv, workerEnvSchema } from '@di/config';
import type { PrismaClient } from '@di/db';
import { createContext, type WorkerContext } from '../src/context.js';
import { runCorrelation } from '../src/processors/correlation.js';
import { runHealthCheck } from '../src/processors/health.js';
import { runPackageMetadata } from '../src/processors/intel.js';
import { runNotification, type Channels } from '../src/processors/notifications.js';
import { runRisk } from '../src/processors/risk.js';
import { runRepoScan, type RepoSource } from '../src/processors/scan.js';
import { runVulnSync } from '../src/processors/vulns.js';

let ctx: WorkerContext;
let prisma: PrismaClient;
const sent: { to: string; subject: string }[] = [];
const channels: Channels = {
  emailConfigured: true,
  sendEmail: async (to, subject) => void sent.push({ to, subject }),
  sendPush: async (m) => m.map((x) => ({ token: String(x.to), ok: true })),
};

beforeAll(() => {
  ctx = createContext(loadEnv(workerEnvSchema), { log: { info() {}, warn() {}, error() {}, debug() {} } as never });
  prisma = ctx.prisma;
});
afterAll(async () => {
  await ctx.close();
});
beforeEach(async () => {
  const rows = await prisma.$queryRaw<{ tablename: string }[]>`SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename <> '_prisma_migrations'`;
  await prisma.$executeRawUnsafe(`TRUNCATE ${rows.map((r) => `"${r.tablename}"`).join(', ')} CASCADE`);
  await ctx.redis.flushdb();
  sent.length = 0;
});

async function fixture() {
  const user = await prisma.user.create({ data: { email: `u${Date.now()}@example.com`, name: 'U', passwordHash: 'x' } });
  const org = await prisma.organization.create({ data: { name: 'Org', slug: `org-${Date.now()}`, memberships: { create: { userId: user.id, role: 'OWNER' } } } });
  const project = await prisma.project.create({ data: { organizationId: org.id, name: 'Web', slug: 'web' } });
  return { user, org, project };
}

describe('repository scan', () => {
  it('extracts dependencies with provenance, updates on rescan and marks removed ones', async () => {
    const { org, project } = await fixture();
    const inst = await prisma.gitHubInstallation.create({ data: { organizationId: org.id, installationId: 1n, accountLogin: 'acme', accountType: 'Organization' } });
    const repo = await prisma.repository.create({ data: { organizationId: org.id, installationId: inst.id, githubId: 10n, fullName: 'acme/web', defaultBranch: 'main', private: true, htmlUrl: 'https://github.com/acme/web', projectId: project.id } });
    const files: Record<string, string> = {
      'package.json': JSON.stringify({ dependencies: { lodash: '^4.17.0' } }),
      'package-lock.json': JSON.stringify({ lockfileVersion: 3, packages: { '': { dependencies: { lodash: '^4.17.0' } }, 'node_modules/lodash': { version: '4.17.20' }, 'node_modules/minimist': { version: '1.2.5' } } }),
      'src/index.ts': 'import x from "stripe"', // source files are never fetched
      'api/requirements.txt': 'django==3.2.0\n',
    };
    const fetched: string[] = [];
    const source = (f: Record<string, string>): RepoSource => ({
      resolveCommit: async () => 'abc123',
      listFiles: async () => Object.keys(f).map((path) => ({ path, sha: path, size: f[path]!.length })),
      readFile: async (sha) => (fetched.push(sha), f[sha]!),
    });

    const scan1 = await prisma.scan.create({ data: { organizationId: org.id, repositoryId: repo.id, trigger: 'MANUAL' } });
    await runRepoScan(ctx, { scanId: scan1.id }, undefined, source(files));
    expect(fetched).not.toContain('src/index.ts');
    const s1 = await prisma.scan.findUniqueOrThrow({ where: { id: scan1.id } });
    expect(s1).toMatchObject({ status: 'SUCCEEDED', commitSha: 'abc123', dependencyCount: 3 });
    expect(s1.filesScanned).toEqual(['api/requirements.txt', 'package-lock.json', 'package.json']);
    const deps = await prisma.projectDependency.findMany({ where: { repositoryId: repo.id }, include: { package: true } });
    expect(deps.find((d) => d.package.name === 'lodash')).toMatchObject({ version: '4.17.20', direct: true, declaredConstraint: '^4.17.0', scanId: scan1.id, manifestPath: 'package-lock.json', source: 'SCAN' });
    expect(deps.find((d) => d.package.name === 'minimist')).toMatchObject({ direct: false });

    // Rescan after upgrading lodash and dropping django.
    const files2 = { ...files, 'package-lock.json': files['package-lock.json']!.replace('4.17.20', '4.17.21') };
    delete (files2 as Record<string, string>)['api/requirements.txt'];
    const scan2 = await prisma.scan.create({ data: { organizationId: org.id, repositoryId: repo.id, trigger: 'WEBHOOK' } });
    await runRepoScan(ctx, { scanId: scan2.id }, undefined, source(files2));
    const active = await prisma.projectDependency.findMany({ where: { repositoryId: repo.id, removedAt: null }, include: { package: true } });
    expect(active.map((d) => `${d.package.name}@${d.version}`).sort()).toEqual(['lodash@4.17.21', 'minimist@1.2.5']);
    expect(active.find((d) => d.package.name === 'minimist')!.scanId).toBe(scan2.id);
    expect(await prisma.projectDependency.count({ where: { repositoryId: repo.id, removedAt: { not: null } } })).toBe(2);
  });

  it('marks the scan FAILED with an error on the final attempt', async () => {
    const { org, project } = await fixture();
    const inst = await prisma.gitHubInstallation.create({ data: { organizationId: org.id, installationId: 2n, accountLogin: 'a', accountType: 'User' } });
    const repo = await prisma.repository.create({ data: { organizationId: org.id, installationId: inst.id, githubId: 11n, fullName: 'a/b', defaultBranch: 'main', private: false, htmlUrl: 'x', projectId: project.id } });
    const scan = await prisma.scan.create({ data: { organizationId: org.id, repositoryId: repo.id, trigger: 'MANUAL' } });
    const broken: RepoSource = { resolveCommit: async () => { throw new Error('GitHub API 404: Not Found'); }, listFiles: async () => [], readFile: async () => '' };
    await expect(runRepoScan(ctx, { scanId: scan.id }, { attemptsMade: 0, opts: { attempts: 2 } }, broken)).rejects.toThrow();
    expect((await prisma.scan.findUniqueOrThrow({ where: { id: scan.id } })).status).toBe('QUEUED');
    await expect(runRepoScan(ctx, { scanId: scan.id }, { attemptsMade: 1, opts: { attempts: 2 } }, broken)).rejects.toThrow();
    expect(await prisma.scan.findUniqueOrThrow({ where: { id: scan.id } })).toMatchObject({ status: 'FAILED', error: 'GitHub API 404: Not Found' });
  });
});

describe('vulnerability ingestion', () => {
  const osvRecord = (id: string, aliases: string[], severity?: string, extra: object = {}) => ({
    id,
    modified: '2024-01-02T00:00:00Z',
    aliases,
    summary: `${id} summary`,
    ...(severity ? { database_specific: { severity } } : {}),
    affected: [{ package: { ecosystem: 'npm', name: 'lodash' }, ranges: [{ type: 'SEMVER', events: [{ introduced: '0' }, { fixed: '4.17.21' }] }] }],
    ...extra,
  });

  it('matches via OSV, deduplicates aliases, keeps source severity, creates findings and resolves on upgrade', async () => {
    const { org, project } = await fixture();
    const pkg = await prisma.package.create({ data: { ecosystem: 'npm', name: 'lodash' } });
    const dep = await prisma.projectDependency.create({ data: { organizationId: org.id, projectId: project.id, packageId: pkg.id, version: '4.17.20', source: 'MANUAL' } });
    // OSV returns the GHSA record and a duplicate record from another database with the same CVE alias.
    const records: Record<string, object> = {
      'GHSA-aaaa-bbbb-cccc': osvRecord('GHSA-aaaa-bbbb-cccc', ['CVE-2021-1'], 'CRITICAL'),
      'OSV-DUP-1': osvRecord('OSV-DUP-1', ['GHSA-aaaa-bbbb-cccc', 'CVE-2021-1']),
      'GHSA-noseverity': osvRecord('GHSA-noseverity', []),
    };
    let fetchCount = 0;
    const fetcher = (async (url: string, init?: RequestInit) => {
      if (url.endsWith('/v1/querybatch')) {
        const body = JSON.parse(String(init!.body)) as { queries: { version: string }[] };
        return { results: body.queries.map((q) => ({ vulns: q.version === '4.17.20' ? Object.keys(records).map((id) => ({ id, modified: '2024-01-02T00:00:00Z' })) : [] })) };
      }
      fetchCount++;
      return records[decodeURIComponent(url.split('/').pop()!)]!;
    }) as never;

    const r = await runVulnSync(ctx, { packageIds: [pkg.id] }, fetcher);
    expect(r.newFindings).toBe(2); // the duplicate collapsed into the GHSA record
    const findings = await prisma.finding.findMany({ where: { dependencyId: dep.id, resolvedAt: null }, include: { advisory: true } });
    expect(findings.map((f) => f.advisory.sourceId).sort()).toEqual(['GHSA-aaaa-bbbb-cccc', 'GHSA-noseverity']);
    expect(findings.find((f) => f.advisory.sourceId === 'GHSA-noseverity')!.advisory).toMatchObject({ severity: 'UNRATED', severitySource: 'NONE' });
    const adv = await prisma.advisory.findUniqueOrThrow({ where: { sourceId: 'GHSA-aaaa-bbbb-cccc' }, include: { affected: true } });
    expect(adv).toMatchObject({ severity: 'CRITICAL', severitySource: 'DATABASE' });
    expect(adv.ingestedAt).toBeInstanceOf(Date);
    expect(adv.affected[0]).toMatchObject({ packageName: 'lodash', patched: ['4.17.21'] });

    // Second sync: unchanged advisories are not re-fetched and no duplicate findings appear.
    fetchCount = 0;
    expect((await runVulnSync(ctx, { packageIds: [pkg.id] }, fetcher)).newFindings).toBe(0);
    expect(fetchCount).toBe(0);

    // Upgrade → findings resolved.
    await prisma.projectDependency.update({ where: { id: dep.id }, data: { version: '4.17.21' } });
    await runVulnSync(ctx, { packageIds: [pkg.id] }, fetcher);
    expect(await prisma.finding.count({ where: { dependencyId: dep.id, resolvedAt: null } })).toBe(0);
  });

  it('critical/malicious findings open one incident and notify once per advisory', async () => {
    const { org, project, user } = await fixture();
    const pkg = await prisma.package.create({ data: { ecosystem: 'npm', name: 'evil-pkg' } });
    const dep = await prisma.projectDependency.create({ data: { organizationId: org.id, projectId: project.id, packageId: pkg.id, version: '1.0.0', source: 'MANUAL' } });
    const adv = await prisma.advisory.create({ data: { source: 'OSV', sourceId: 'MAL-2026-1', canonicalId: 'MAL-2026-1', aliases: [], severity: 'CRITICAL', severitySource: 'DATABASE', malicious: true, summary: 'Malicious code in evil-pkg' } });
    const f = await prisma.finding.create({ data: { organizationId: org.id, dependencyId: dep.id, advisoryId: adv.id } });
    await runCorrelation(ctx, { type: 'FINDINGS', organizationId: org.id, findingIds: [f.id] });
    await runCorrelation(ctx, { type: 'FINDINGS', organizationId: org.id, findingIds: [f.id] });
    const incidents = await prisma.incident.findMany({ where: { organizationId: org.id }, include: { projects: true } });
    expect(incidents).toHaveLength(1);
    expect(incidents[0]).toMatchObject({ kind: 'VULNERABILITY', severity: 'CRITICAL', status: 'OPEN' });
    expect(incidents[0]!.projects.map((p) => p.projectId)).toEqual([project.id]);
    const job = { organizationId: org.id, event: 'MALICIOUS_PACKAGE' as const, title: 't', body: 'b', dedupKey: `advisory:${adv.id}` };
    await runNotification(ctx, job, channels);
    await runNotification(ctx, job, channels);
    expect(await prisma.notification.count({ where: { userId: user.id } })).toBe(1);
    expect(sent).toHaveLength(1);
  });
});

describe('health monitoring → incidents → notifications', () => {
  let server: http.Server;
  let port: number;
  let mode: 'ok' | 'down' = 'ok';
  beforeAll(async () => {
    server = http.createServer((_, res) => {
      res.writeHead(mode === 'ok' ? 200 : 503).end();
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    port = (server.address() as AddressInfo).port;
  });
  afterAll(() => new Promise<void>((r) => server.close(() => r())));

  it('blocks private endpoints by default even if one was stored', async () => {
    const { org, project } = await fixture();
    const s = await prisma.service.create({ data: { organizationId: org.id, projectId: project.id, name: 'Internal', category: 'API', endpoint: 'http://169.254.169.254/latest/meta-data/', monitoringEnabled: true } });
    const strict = { ...ctx, env: { ...ctx.env, MONITOR_ALLOW_PRIVATE_NETWORKS: false } };
    const r = await runHealthCheck(strict, { serviceId: s.id });
    expect(r).toMatchObject({ outcome: 'BLOCKED', status: 'UNKNOWN' });
  });

  it('needs 3 consecutive failures to confirm, opens one incident, notifies once, resolves on recovery', async () => {
    const { org, project, user } = await fixture();
    await prisma.pushToken.create({ data: { userId: user.id, token: 'ExponentPushToken[testtoken1234567890]', platform: 'ios' } });
    const s = await prisma.service.create({
      data: { organizationId: org.id, projectId: project.id, name: 'Payments', category: 'PAYMENTS', endpoint: `http://127.0.0.1:${port}/health`, monitoringEnabled: true, timeoutMs: 2000 },
    });
    // Local test server needs private networks + its port (test env only).
    const local = { ...ctx, env: { ...ctx.env, MONITOR_ALLOW_PRIVATE_NETWORKS: true, MONITOR_ALLOWED_PORTS: [String(port)] } };
    const step = async () => {
      await runHealthCheck(local, { serviceId: s.id });
      const svc = await prisma.service.findUniqueOrThrow({ where: { id: s.id } });
      if (svc.status !== 'UNKNOWN') await runCorrelation(local, { type: 'SERVICE_STATUS', organizationId: org.id, serviceId: s.id });
      return svc.status;
    };
    mode = 'ok';
    expect(await step()).toBe('HEALTHY');
    mode = 'down';
    expect(await step()).toBe('DEGRADED');
    expect(await step()).toBe('SUSPECTED_OUTAGE');
    expect(await step()).toBe('CONFIRMED_OUTAGE');
    expect(await step()).toBe('CONFIRMED_OUTAGE');
    const open = await prisma.incident.findMany({ where: { serviceId: s.id, status: { not: 'RESOLVED' } } });
    expect(open).toHaveLength(1);
    expect(open[0]).toMatchObject({ kind: 'OUTAGE', severity: 'CRITICAL' });

    // Drain notification jobs that correlation enqueued.
    const q = ctx.queue('notifications');
    for (const j of (await q.getJobs(['waiting', 'delayed'])).sort((a, b) => a.timestamp - b.timestamp)) await runNotification(ctx, j.data, channels);
    const notes = await prisma.notification.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'asc' } });
    expect(notes.map((n) => n.event)).toEqual(['SERVICE_DEGRADED', 'SERVICE_OUTAGE']);
    const deliveries = await prisma.notificationDelivery.findMany({ where: { notificationId: notes[1]!.id } });
    expect(deliveries.map((d) => `${d.channel}:${d.status}`).sort()).toEqual(['EMAIL:SENT', 'PUSH:SENT']);

    mode = 'ok';
    expect(await step()).toBe('DEGRADED'); // recovering
    expect(await step()).toBe('DEGRADED');
    expect(await prisma.incident.count({ where: { serviceId: s.id, status: { not: 'RESOLVED' } } })).toBe(1);
    expect(await step()).toBe('HEALTHY');
    expect(await prisma.incident.count({ where: { serviceId: s.id, status: 'RESOLVED' } })).toBe(1);
    const changes = await prisma.serviceStatusChange.findMany({ where: { serviceId: s.id }, orderBy: { at: 'asc' } });
    expect(changes.map((c) => c.toStatus)).toEqual(['HEALTHY', 'DEGRADED', 'SUSPECTED_OUTAGE', 'CONFIRMED_OUTAGE', 'DEGRADED', 'HEALTHY']);
    expect(await prisma.healthCheck.count({ where: { serviceId: s.id } })).toBe(8);
  });

  it('respects preferences: disabled channels are not delivered', async () => {
    const { org, user } = await fixture();
    await prisma.notificationPreference.create({ data: { userId: user.id, event: 'SERVICE_DEGRADED', email: false, push: false, inApp: true } });
    await runNotification(ctx, { organizationId: org.id, event: 'SERVICE_DEGRADED', title: 't', body: 'b', dedupKey: 'x' }, channels);
    expect(sent).toHaveLength(0);
    expect(await prisma.notificationDelivery.count()).toBe(0);
    expect(await prisma.notification.count()).toBe(1);
  });
});

describe('risk and package metadata', () => {
  it('computes an explainable snapshot from stored evidence only', async () => {
    const { org, project } = await fixture();
    const pkg = await prisma.package.create({ data: { ecosystem: 'npm', name: 'request', latestVersion: '3.0.0', deprecated: true } });
    await prisma.projectDependency.create({ data: { organizationId: org.id, projectId: project.id, packageId: pkg.id, version: '2.88.2', source: 'MANUAL', direct: true } });
    await runRisk(ctx, { organizationId: org.id });
    const snap = await prisma.riskSnapshot.findFirstOrThrow({ where: { projectId: project.id } });
    expect(snap.score).toBe(3 + 1);
    expect((snap.factors as { key: string }[]).map((f) => f.key).sort()).toEqual(['deprecated', 'outdated']);
    await runRisk(ctx, { organizationId: org.id });
    expect(await prisma.riskSnapshot.count({ where: { projectId: project.id } })).toBe(1); // unchanged → no duplicate
  });

  it('detects newly deprecated packages and records registry errors', async () => {
    const { org, project } = await fixture();
    const a = await prisma.package.create({ data: { ecosystem: 'npm', name: 'old-lib' } });
    const b = await prisma.package.create({ data: { ecosystem: 'PyPI', name: 'missing-lib' } });
    for (const p of [a, b]) await prisma.projectDependency.create({ data: { organizationId: org.id, projectId: project.id, packageId: p.id, version: '1.0.0', source: 'MANUAL' } });
    const fetcher = (async (url: string) => {
      if (url.includes('registry.npmjs.org')) return { 'dist-tags': { latest: '2.0.0' }, modified: '2020-01-01T00:00:00Z', versions: { '2.0.0': { deprecated: 'Use new-lib' } } };
      throw Object.assign(new Error('HTTP 404'), { status: 404 });
    }) as never;
    const r = await runPackageMetadata(ctx, { packageIds: [a.id, b.id] }, fetcher);
    expect(r.newlyDeprecated).toBe(1);
    expect(await prisma.package.findUniqueOrThrow({ where: { id: a.id } })).toMatchObject({ deprecated: true, deprecationMessage: 'Use new-lib', latestVersion: '2.0.0' });
    expect((await prisma.package.findUniqueOrThrow({ where: { id: b.id } })).metadataError).toBe('Package not found in registry');
  });
});

describe('background job reliability (real BullMQ + Redis)', () => {
  it('retries failed jobs with backoff until they succeed', async () => {
    const name = `retry-test-${Date.now()}`;
    const q = new Queue(name, { connection: ctx.redis });
    const events = new QueueEvents(name, { connection: ctx.redis.duplicate() });
    let attempts = 0;
    const w = new Worker(name, async () => {
      attempts++;
      if (attempts < 3) throw new Error('transient');
      return 'ok';
    }, { connection: ctx.redis.duplicate() });
    const job = await q.add('x', {}, { attempts: 5, backoff: { type: 'fixed', delay: 50 } });
    expect(await job.waitUntilFinished(events, 10_000)).toBe('ok');
    expect(attempts).toBe(3);
    await w.close();
    await events.close();
    await q.close();
  });

  it('a job interrupted by a worker crash is recovered by another worker (stalled job)', async () => {
    const name = `stall-test-${Date.now()}`;
    const q = new Queue(name, { connection: ctx.redis });
    const events = new QueueEvents(name, { connection: ctx.redis.duplicate() });
    // Worker 1 takes the job and "crashes": lock is never renewed.
    const w1 = new Worker(name, () => new Promise(() => {}), { connection: ctx.redis.duplicate(), lockDuration: 1000, stalledInterval: 500, maxStalledCount: 2 });
    const job = await q.add('x', { v: 1 });
    await new Promise((r) => setTimeout(r, 300));
    await w1.close(true); // force close without completing (simulated crash)
    const w2 = new Worker(name, async () => 'recovered', { connection: ctx.redis.duplicate(), lockDuration: 1000, stalledInterval: 500 });
    expect(await job.waitUntilFinished(events, 15_000)).toBe('recovered');
    await w2.close();
    await events.close();
    await q.close();
  });
});
