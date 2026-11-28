import { createHmac } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { auth, createOrg, createTestApp, resetDb, signUp, type TestContext } from './helpers.js';

let ctx: TestContext;
beforeAll(async () => {
  ctx = await createTestApp();
});
afterAll(async () => {
  await ctx.app.close();
});
beforeEach(async () => {
  await resetDb(ctx.prisma);
});

async function twoTenants() {
  const a = await signUp(ctx, 'alice');
  const b = await signUp(ctx, 'bob');
  const orgA = await createOrg(ctx, a.token, 'Org A');
  const orgB = await createOrg(ctx, b.token, 'Org B');
  const projA = (await ctx.http.post(`/api/v1/orgs/${orgA.id}/projects`).set(auth(a.token)).send({ name: 'Web' })).body;
  const projB = (await ctx.http.post(`/api/v1/orgs/${orgB.id}/projects`).set(auth(b.token)).send({ name: 'Web' })).body;
  return { a, b, orgA, orgB, projA, projB };
}

describe('projects', () => {
  it('creates, lists with counts, updates and deletes', async () => {
    const { a, orgA, projA } = await twoTenants();
    expect(projA.slug).toBe('web');
    const list = await ctx.http.get(`/api/v1/orgs/${orgA.id}/projects`).set(auth(a.token));
    expect(list.body).toHaveLength(1);
    expect(list.body[0].counts).toEqual({ repositories: 0, dependencies: 0, services: 0, openIncidents: 0 });
    const upd = await ctx.http.patch(`/api/v1/orgs/${orgA.id}/projects/${projA.id}`).set(auth(a.token)).send({ description: 'Customer site' });
    expect(upd.body.description).toBe('Customer site');
    await ctx.http.delete(`/api/v1/orgs/${orgA.id}/projects/${projA.id}`).set(auth(a.token)).expect(204);
  });
});

describe('cross-tenant isolation (IDOR)', () => {
  it('cannot read or modify another org’s project through own org route', async () => {
    const { a, orgA, projB } = await twoTenants();
    expect((await ctx.http.get(`/api/v1/orgs/${orgA.id}/projects/${projB.id}`).set(auth(a.token))).status).toBe(404);
    expect((await ctx.http.patch(`/api/v1/orgs/${orgA.id}/projects/${projB.id}`).set(auth(a.token)).send({ name: 'hacked' })).status).toBe(404);
    expect((await ctx.http.delete(`/api/v1/orgs/${orgA.id}/projects/${projB.id}`).set(auth(a.token))).status).toBe(404);
    expect((await ctx.prisma.project.findUniqueOrThrow({ where: { id: projB.id } })).name).toBe('Web');
  });

  it('cannot attach dependencies or services to another org’s project', async () => {
    const { a, orgA, projB } = await twoTenants();
    const dep = await ctx.http.post(`/api/v1/orgs/${orgA.id}/dependencies`).set(auth(a.token)).send({ projectId: projB.id, ecosystem: 'npm', name: 'lodash', installedVersion: '4.17.20' });
    expect(dep.status).toBe(404);
    const svc = await ctx.http.post(`/api/v1/orgs/${orgA.id}/services`).set(auth(a.token)).send({ projectId: projB.id, name: 'X', category: 'API' });
    expect(svc.status).toBe(404);
  });

  it('cannot read another org’s dependencies, services, incidents or findings by id', async () => {
    const { a, b, orgA, orgB, projB } = await twoTenants();
    const dep = (await ctx.http.post(`/api/v1/orgs/${orgB.id}/dependencies`).set(auth(b.token)).send({ projectId: projB.id, ecosystem: 'npm', name: 'lodash', installedVersion: '4.17.20' })).body;
    const svc = (await ctx.http.post(`/api/v1/orgs/${orgB.id}/services`).set(auth(b.token)).send({ projectId: projB.id, name: 'Stripe', category: 'PAYMENTS' })).body;
    const inc = await ctx.prisma.incident.create({ data: { organizationId: orgB.id, kind: 'OUTAGE', severity: 'HIGH', title: 'secret' } });
    for (const path of [`dependencies/${dep.id}`, `services/${svc.id}`, `services/${svc.id}/checks`, `services/${svc.id}/metrics`, `incidents/${inc.id}`]) {
      expect((await ctx.http.get(`/api/v1/orgs/${orgA.id}/${path}`).set(auth(a.token))).status, path).toBe(404);
    }
    expect((await ctx.http.delete(`/api/v1/orgs/${orgA.id}/dependencies/${dep.id}`).set(auth(a.token))).status).toBe(404);
    expect((await ctx.http.patch(`/api/v1/orgs/${orgA.id}/services/${svc.id}`).set(auth(a.token)).send({ name: 'x' })).status).toBe(404);
    expect((await ctx.http.post(`/api/v1/orgs/${orgA.id}/incidents/${inc.id}/resolve`).set(auth(a.token))).status).toBe(404);
    // Lists never leak other tenants' rows.
    expect((await ctx.http.get(`/api/v1/orgs/${orgA.id}/dependencies`).set(auth(a.token))).body.total).toBe(0);
    expect((await ctx.http.get(`/api/v1/orgs/${orgA.id}/services`).set(auth(a.token))).body).toEqual([]);
    expect((await ctx.http.get(`/api/v1/orgs/${orgA.id}/incidents`).set(auth(a.token))).body.total).toBe(0);
  });

  it('advisory impact only includes the caller’s organization', async () => {
    const { a, b, orgA, orgB, projA, projB } = await twoTenants();
    const depA = (await ctx.http.post(`/api/v1/orgs/${orgA.id}/dependencies`).set(auth(a.token)).send({ projectId: projA.id, ecosystem: 'npm', name: 'lodash', installedVersion: '4.17.20' })).body;
    const depB = (await ctx.http.post(`/api/v1/orgs/${orgB.id}/dependencies`).set(auth(b.token)).send({ projectId: projB.id, ecosystem: 'npm', name: 'lodash', installedVersion: '4.17.19' })).body;
    const adv = await ctx.prisma.advisory.create({ data: { source: 'OSV', sourceId: 'GHSA-test-0001', canonicalId: 'GHSA-test-0001', aliases: [], severity: 'HIGH', severitySource: 'DATABASE' } });
    await ctx.prisma.finding.createMany({ data: [{ organizationId: orgA.id, dependencyId: depA.id, advisoryId: adv.id }, { organizationId: orgB.id, dependencyId: depB.id, advisoryId: adv.id }] });
    const res = await ctx.http.get(`/api/v1/orgs/${orgA.id}/advisories/${adv.id}`).set(auth(a.token));
    expect(res.status).toBe(200);
    expect(res.body.impact.projects).toEqual([expect.objectContaining({ id: projA.id, installedVersions: ['4.17.20'] })]);
    const vulns = await ctx.http.get(`/api/v1/orgs/${orgA.id}/vulnerabilities`).set(auth(a.token));
    expect(vulns.body.total).toBe(1);
    expect(vulns.body.items[0].installedVersion).toBe('4.17.20');
  });
});

describe('dependencies', () => {
  it('manual dependency CRUD with validation and PyPI name normalisation', async () => {
    const { a, orgA, projA } = await twoTenants();
    const bad = await ctx.http.post(`/api/v1/orgs/${orgA.id}/dependencies`).set(auth(a.token)).send({ projectId: projA.id, ecosystem: 'npm', name: 'x', installedVersion: 'not-a-version' });
    expect(bad.status).toBe(400);
    const d = await ctx.http.post(`/api/v1/orgs/${orgA.id}/dependencies`).set(auth(a.token)).send({ projectId: projA.id, ecosystem: 'PyPI', name: 'Django_REST.framework', installedVersion: '3.14.0' });
    expect(d.status).toBe(201);
    expect(d.body).toMatchObject({ name: 'django-rest-framework', source: 'MANUAL', installedVersion: '3.14.0' });
    const dup = await ctx.http.post(`/api/v1/orgs/${orgA.id}/dependencies`).set(auth(a.token)).send({ projectId: projA.id, ecosystem: 'PyPI', name: 'django-rest-framework', installedVersion: '3.14.0' });
    expect(dup.status).toBe(409);
    const upd = await ctx.http.patch(`/api/v1/orgs/${orgA.id}/dependencies/${d.body.id}`).set(auth(a.token)).send({ installedVersion: '3.15.1' });
    expect(upd.body.installedVersion).toBe('3.15.1');
    const list = await ctx.http.get(`/api/v1/orgs/${orgA.id}/dependencies?q=django&ecosystem=PyPI`).set(auth(a.token));
    expect(list.body.total).toBe(1);
    await ctx.http.delete(`/api/v1/orgs/${orgA.id}/dependencies/${d.body.id}`).set(auth(a.token)).expect(204);
  });

  it('scanned dependencies cannot be edited or deleted manually', async () => {
    const { a, orgA, projA } = await twoTenants();
    const pkg = await ctx.prisma.package.create({ data: { ecosystem: 'npm', name: 'react' } });
    const dep = await ctx.prisma.projectDependency.create({ data: { organizationId: orgA.id, projectId: projA.id, packageId: pkg.id, version: '18.2.0', source: 'SCAN' } });
    expect((await ctx.http.patch(`/api/v1/orgs/${orgA.id}/dependencies/${dep.id}`).set(auth(a.token)).send({ installedVersion: '1.0.0' })).status).toBe(409);
    expect((await ctx.http.delete(`/api/v1/orgs/${orgA.id}/dependencies/${dep.id}`).set(auth(a.token))).status).toBe(409);
  });

  it('viewer cannot register dependencies', async () => {
    const { orgA, projA } = await twoTenants();
    const v = await signUp(ctx, 'viewer');
    await ctx.prisma.membership.create({ data: { organizationId: orgA.id, userId: v.userId, role: 'VIEWER' } });
    expect((await ctx.http.post(`/api/v1/orgs/${orgA.id}/dependencies`).set(auth(v.token)).send({ projectId: projA.id, ecosystem: 'npm', name: 'lodash' })).status).toBe(403);
  });
});

describe('services & SSRF validation at write time', () => {
  it.each([
    'http://localhost/',
    'http://127.0.0.1/',
    'http://169.254.169.254/latest/meta-data/',
    'http://[::1]/',
    'http://10.0.0.1/',
    'http://metadata.google.internal/',
    'http://example.com:6379/',
    'file:///etc/passwd',
    'http://user:pass@example.com/',
  ])('rejects %s', async (endpoint) => {
    const { a, orgA, projA } = await twoTenants();
    const res = await ctx.http.post(`/api/v1/orgs/${orgA.id}/services`).set(auth(a.token)).send({ projectId: projA.id, name: 'X', category: 'API', endpoint, monitoringEnabled: true });
    expect(res.status).toBe(400);
    expect(await ctx.prisma.service.count()).toBe(0);
  });

  it('rejects endpoint updates to private targets too', async () => {
    const { a, orgA, projA } = await twoTenants();
    const s = (await ctx.http.post(`/api/v1/orgs/${orgA.id}/services`).set(auth(a.token)).send({ projectId: projA.id, name: 'Stripe', category: 'PAYMENTS' })).body;
    expect((await ctx.http.patch(`/api/v1/orgs/${orgA.id}/services/${s.id}`).set(auth(a.token)).send({ endpoint: 'http://192.168.1.1/admin' })).status).toBe(400);
  });

  it('requires an endpoint to enable monitoring and validates ranges', async () => {
    const { a, orgA, projA } = await twoTenants();
    expect((await ctx.http.post(`/api/v1/orgs/${orgA.id}/services`).set(auth(a.token)).send({ projectId: projA.id, name: 'X', category: 'API', monitoringEnabled: true })).status).toBe(400);
    expect((await ctx.http.post(`/api/v1/orgs/${orgA.id}/services`).set(auth(a.token)).send({ projectId: projA.id, name: 'X', category: 'API', intervalSeconds: 5 })).status).toBe(400);
  });

  it('accepts public endpoints and computes metrics from stored observations', async () => {
    const { a, orgA, projA } = await twoTenants();
    const s = await ctx.http.post(`/api/v1/orgs/${orgA.id}/services`).set(auth(a.token)).send({ projectId: projA.id, name: 'GitHub', category: 'API', endpoint: 'https://api.github.com/zen', monitoringEnabled: true });
    expect(s.status).toBe(201);
    expect(s.body.status).toBe('UNKNOWN');
    const now = Date.now();
    await ctx.prisma.healthCheck.createMany({
      data: [
        ...Array.from({ length: 9 }, (_, i) => ({ organizationId: orgA.id, serviceId: s.body.id, checkedAt: new Date(now - i * 60_000), outcome: 'SUCCESS' as const, httpStatus: 200, latencyMs: 100 + i })),
        { organizationId: orgA.id, serviceId: s.body.id, checkedAt: new Date(now - 10 * 60_000), outcome: 'TIMEOUT' as const },
      ],
    });
    const m = await ctx.http.get(`/api/v1/orgs/${orgA.id}/services/${s.body.id}/metrics?hours=24`).set(auth(a.token));
    expect(m.body).toMatchObject({ sampleCount: 10, uptimePercent: 90, failureRatePercent: 10, p50LatencyMs: 104, p95LatencyMs: null, p99LatencyMs: null });
    expect(m.body.series.length).toBeGreaterThan(0);
  });
});

describe('overview & notifications', () => {
  it('overview reflects only real stored data', async () => {
    const { a, orgA } = await twoTenants();
    const o = await ctx.http.get(`/api/v1/orgs/${orgA.id}/overview`).set(auth(a.token));
    expect(o.status).toBe(200);
    expect(o.body).toMatchObject({ projects: 1, dependencies: 0, services: 0, openIncidents: 0 });
    expect(Object.values(o.body.vulnerabilitiesBySeverity).every((n) => n === 0)).toBe(true);
  });

  it('notification preferences default to enabled and can be changed; users only see their own notifications', async () => {
    const { a, b, orgA } = await twoTenants();
    const prefs = await ctx.http.get('/api/v1/me/notification-preferences').set(auth(a.token));
    expect(prefs.body.every((p: { email: boolean }) => p.email)).toBe(true);
    const upd = await ctx.http.put('/api/v1/me/notification-preferences').set(auth(a.token)).send({ preferences: [{ event: 'SERVICE_DEGRADED', email: false, push: true, inApp: true }] });
    expect(upd.body.find((p: { event: string }) => p.event === 'SERVICE_DEGRADED').email).toBe(false);
    await ctx.prisma.membership.create({ data: { organizationId: orgA.id, userId: b.userId, role: 'VIEWER' } });
    const n = await ctx.prisma.notification.create({ data: { organizationId: orgA.id, userId: a.userId, event: 'SERVICE_OUTAGE', title: 't', body: 'b', dedupKey: 'k' } });
    expect((await ctx.http.get(`/api/v1/orgs/${orgA.id}/notifications`).set(auth(b.token))).body.total).toBe(0);
    expect((await ctx.http.post(`/api/v1/orgs/${orgA.id}/notifications/${n.id}/read`).set(auth(b.token))).status).toBe(404);
    expect((await ctx.http.post(`/api/v1/orgs/${orgA.id}/notifications/${n.id}/read`).set(auth(a.token))).status).toBe(204);
  });

  it('rejects push tokens that are not Expo tokens', async () => {
    const { a } = await twoTenants();
    expect((await ctx.http.post('/api/v1/me/push-tokens').set(auth(a.token)).send({ token: 'abc', platform: 'ios' })).status).toBe(400);
    expect((await ctx.http.post('/api/v1/me/push-tokens').set(auth(a.token)).send({ token: 'ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]', platform: 'ios' })).status).toBe(204);
  });
});

describe('GitHub', () => {
  it('reports not-configured instead of faking an integration', async () => {
    const { a, orgA } = await twoTenants();
    const s = await ctx.http.get(`/api/v1/orgs/${orgA.id}/github`).set(auth(a.token));
    expect(s.body.configured).toBe(!!process.env.GITHUB_APP_ID && !!process.env.GITHUB_APP_SLUG && !!process.env.GITHUB_APP_PRIVATE_KEY);
    if (!s.body.configured) {
      expect((await ctx.http.get(`/api/v1/orgs/${orgA.id}/github/install-url`).set(auth(a.token))).status).toBe(503);
    }
  });

  it('webhooks: rejects bad signatures, accepts valid ones, de-duplicates deliveries', async () => {
    const secret = process.env.GITHUB_WEBHOOK_SECRET;
    if (!secret) {
      const r = await ctx.http.post('/api/v1/github/webhooks').send({});
      expect(r.status).toBe(503);
      return;
    }
    const body = JSON.stringify({ action: 'created', installation: { id: 999999 } });
    const sig = `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;
    const post = (s: string, id: string) =>
      ctx.http.post('/api/v1/github/webhooks').set('content-type', 'application/json').set('x-github-event', 'installation').set('x-github-delivery', id).set('x-hub-signature-256', s).send(body);
    expect((await post('sha256=deadbeef', 'd1')).status).toBe(401);
    expect((await post(sig, 'd2')).body).toEqual({ ignored: true });
    expect((await post(sig, 'd2')).body).toEqual({ duplicate: true });
  });
});
