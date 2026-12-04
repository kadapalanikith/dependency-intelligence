import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { QUEUES, type TransactionalEmailJob } from '@di/shared-types';
import { QueueService } from '../src/common/infra.module.js';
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

/** Reads links from queued email; no worker runs in these tests. */
async function emailedTokens(to: string, path: string) {
  const jobs = await ctx.app.get(QueueService)['queue'](QUEUES.notifications).getJobs(['waiting', 'delayed', 'prioritized', 'active']);
  return jobs
    .map((j) => j.data as TransactionalEmailJob)
    .filter((d) => d.kind === 'transactional' && d.to === to)
    .flatMap((d) => new RegExp(`/${path}#(\\S+)`).exec(d.text)?.[1] ?? []);
}

describe('email links', () => {
  const forgot = (email: string) => ctx.http.post('/api/v1/auth/forgot-password').send({ email });
  const reset = (token: string, password = 'a-brand-new-password') => ctx.http.post('/api/v1/auth/reset-password').send({ token, password });
  const resetToken = async (email: string) => {
    await forgot(email);
    return vi.waitFor(async () => {
      const [t] = await emailedTokens(email, 'reset-password');
      if (!t) throw new Error('not queued yet');
      return t;
    });
  };

  it('answers identically for known and unknown accounts', async () => {
    const u = await signUp(ctx);
    const known = await forgot(u.email);
    const unknown = await forgot('nobody@example.com');
    expect([known.status, unknown.status]).toEqual([202, 202]);
    expect(known.text).toBe(unknown.text);
    expect(await emailedTokens('nobody@example.com', 'reset-password')).toEqual([]);
  });

  it('resets the password once, signs out every session and confirms the address', async () => {
    const u = await signUp(ctx);
    const token = await resetToken(u.email);
    expect((await ctx.prisma.emailToken.findFirstOrThrow({ where: { userId: u.userId, purpose: 'PASSWORD_RESET' } })).tokenHash).not.toBe(token);
    expect((await reset(token, 'short')).status).toBe(400);
    expect((await reset(token)).status).toBe(204);
    expect((await reset(token, 'attacker-second-use')).status).toBe(400);
    const login = (password: string) => ctx.http.post('/api/v1/auth/login').send({ email: u.email, password });
    expect((await login(u.password)).status).toBe(401);
    const ok = await login('a-brand-new-password');
    expect(ok.status).toBe(200);
    expect(ok.body.user.emailVerified).toBe(true);
    expect((await ctx.http.post('/api/v1/auth/refresh').set('x-client', 'mobile').send({ refreshToken: u.refreshToken })).status).toBe(401);
  });

  it('lets only one of two concurrent resets succeed', async () => {
    const u = await signUp(ctx);
    const token = await resetToken(u.email);
    const codes = (await Promise.all([reset(token, 'first-racing-password'), reset(token, 'second-racing-password')])).map((r) => r.status);
    expect(codes.sort()).toEqual([204, 400]);
  });

  it('rejects expired links and links for another purpose', async () => {
    const u = await signUp(ctx);
    const [verify] = await emailedTokens(u.email, 'verify-email');
    expect((await reset(verify!)).status).toBe(400);
    const token = await resetToken(u.email);
    await ctx.prisma.emailToken.updateMany({ where: { userId: u.userId, purpose: 'PASSWORD_RESET' }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect((await reset(token)).status).toBe(400);
  });

  it('caps reset links per account', async () => {
    const u = await signUp(ctx);
    for (let i = 0; i < 5; i++) {
      await forgot(u.email);
      await vi.waitFor(async () => expect(await ctx.prisma.emailToken.count({ where: { userId: u.userId, purpose: 'PASSWORD_RESET' } })).toBe(Math.min(i + 1, 3)));
    }
    await new Promise((r) => setTimeout(r, 150));
    expect(await ctx.prisma.emailToken.count({ where: { userId: u.userId, purpose: 'PASSWORD_RESET' } })).toBe(3);
  });

  it('verifies an address from the registration email', async () => {
    const u = await signUp(ctx);
    const [token] = await emailedTokens(u.email, 'verify-email');
    expect((await ctx.http.get('/api/v1/auth/me').set(auth(u.token))).body.emailVerified).toBe(false);
    expect((await ctx.http.post('/api/v1/auth/verify-email').send({ token })).status).toBe(204);
    expect((await ctx.http.post('/api/v1/auth/verify-email').send({ token })).status).toBe(400);
    expect((await ctx.http.get('/api/v1/auth/me').set(auth(u.token))).body.emailVerified).toBe(true);
    expect((await ctx.http.post('/api/v1/auth/resend-verification')).status).toBe(401);
    expect((await ctx.http.post('/api/v1/auth/resend-verification').set(auth(u.token))).status).toBe(202);
    expect(await ctx.prisma.emailToken.count({ where: { userId: u.userId, purpose: 'EMAIL_VERIFICATION' } })).toBe(1);
  });
});

describe('authentication', () => {
  it('registers, logs in, and reads /me', async () => {
    const u = await signUp(ctx, 'alice');
    const login = await ctx.http.post('/api/v1/auth/login').set('x-client', 'mobile').send({ email: u.email.toUpperCase(), password: u.password });
    expect(login.status).toBe(200);
    expect(login.body.refreshToken).toBeTruthy();
    const me = await ctx.http.get('/api/v1/auth/me').set(auth(login.body.accessToken));
    expect(me.status).toBe(200);
    expect(me.body.email).toBe(u.email);
    expect(me.body).not.toHaveProperty('passwordHash');
  });

  it('stores only an argon2id hash, never the password', async () => {
    const u = await signUp(ctx);
    const row = await ctx.prisma.user.findUniqueOrThrow({ where: { id: u.userId } });
    expect(row.passwordHash.startsWith('$argon2id$')).toBe(true);
    expect(row.passwordHash).not.toContain(u.password);
  });

  it('rejects duplicate emails, short passwords and unknown fields', async () => {
    const u = await signUp(ctx);
    expect((await ctx.http.post('/api/v1/auth/register').send({ email: u.email, password: 'another-long-pass', name: 'x' })).status).toBe(409);
    const weak = await ctx.http.post('/api/v1/auth/register').send({ email: 'w@example.com', password: 'short', name: 'x' });
    expect(weak.status).toBe(400);
    expect(weak.headers['content-type']).toContain('application/problem+json');
    expect(weak.body.errors[0].path).toBe('password');
    const extra = await ctx.http.post('/api/v1/auth/register').send({ email: 'e@example.com', password: 'long-enough-pass', name: 'x', role: 'OWNER' });
    expect(extra.status).toBe(400);
  });

  it('gives the same error for unknown user and wrong password', async () => {
    const u = await signUp(ctx);
    const wrong = await ctx.http.post('/api/v1/auth/login').send({ email: u.email, password: 'not-the-password' });
    const unknown = await ctx.http.post('/api/v1/auth/login').send({ email: 'nobody@example.com', password: 'not-the-password' });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body.detail).toBe(unknown.body.detail);
  });

  it('rejects missing, malformed, tampered and wrong-algorithm tokens', async () => {
    const u = await signUp(ctx);
    expect((await ctx.http.get('/api/v1/auth/me')).status).toBe(401);
    expect((await ctx.http.get('/api/v1/auth/me').set(auth('garbage'))).status).toBe(401);
    const [h, p, s] = u.token.split('.');
    const tampered = `${h}.${Buffer.from(JSON.stringify({ sub: 'someone-else' })).toString('base64url')}.${s}`;
    expect((await ctx.http.get('/api/v1/auth/me').set(auth(tampered))).status).toBe(401);
    const none = `${Buffer.from('{"alg":"none"}').toString('base64url')}.${p}.`;
    expect((await ctx.http.get('/api/v1/auth/me').set(auth(none))).status).toBe(401);
  });

  it('rotates refresh tokens and revokes the family on reuse', async () => {
    const u = await signUp(ctx);
    const r1 = await ctx.http.post('/api/v1/auth/refresh').set('x-client', 'mobile').send({ refreshToken: u.refreshToken });
    expect(r1.status).toBe(200);
    expect(r1.body.refreshToken).not.toBe(u.refreshToken);
    // Replaying the old token = theft signal → family revoked, including the new token.
    const replay = await ctx.http.post('/api/v1/auth/refresh').set('x-client', 'mobile').send({ refreshToken: u.refreshToken });
    expect(replay.status).toBe(401);
    const afterRevoke = await ctx.http.post('/api/v1/auth/refresh').set('x-client', 'mobile').send({ refreshToken: r1.body.refreshToken });
    expect(afterRevoke.status).toBe(401);
  });

  it('web refresh uses an HttpOnly SameSite=Strict cookie and requires X-Client', async () => {
    const reg = await ctx.http.post('/api/v1/auth/register').send({ email: 'web@example.com', password: 'a-long-test-password', name: 'Web' });
    expect(reg.body.refreshToken).toBeUndefined();
    const cookie = reg.headers['set-cookie']?.[0] as string;
    expect(cookie).toMatch(/di_rt=/);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Strict/);
    expect(cookie).toMatch(/Path=\/api\/v1\/auth/);
    const noHeader = await ctx.http.post('/api/v1/auth/refresh').set('cookie', cookie.split(';')[0]!).send({});
    expect(noHeader.status).toBe(401);
    const ok = await ctx.http.post('/api/v1/auth/refresh').set('cookie', cookie.split(';')[0]!).set('x-client', 'web').send({});
    expect(ok.status).toBe(200);
    expect(ok.body.accessToken).toBeTruthy();
  });

  it('logout revokes the session; password change revokes all sessions', async () => {
    const u = await signUp(ctx);
    await ctx.http.post('/api/v1/auth/logout').send({ refreshToken: u.refreshToken }).expect(204);
    expect((await ctx.http.post('/api/v1/auth/refresh').set('x-client', 'mobile').send({ refreshToken: u.refreshToken })).status).toBe(401);

    const v = await signUp(ctx);
    await ctx.http.post('/api/v1/auth/change-password').set(auth(v.token)).send({ currentPassword: v.password, newPassword: 'brand-new-password-1' }).expect(204);
    expect((await ctx.http.post('/api/v1/auth/refresh').set('x-client', 'mobile').send({ refreshToken: v.refreshToken })).status).toBe(401);
    expect((await ctx.http.post('/api/v1/auth/login').send({ email: v.email, password: 'brand-new-password-1' })).status).toBe(200);
  });
});

describe('organizations, RBAC and tenant isolation', () => {
  it('creator becomes OWNER and the org appears in their list only', async () => {
    const a = await signUp(ctx, 'a');
    const b = await signUp(ctx, 'b');
    const org = await createOrg(ctx, a.token, 'Acme Corp');
    expect(org.slug).toBe('acme-corp');
    const listA = await ctx.http.get('/api/v1/orgs').set(auth(a.token));
    expect(listA.body).toEqual([expect.objectContaining({ id: org.id, role: 'OWNER' })]);
    const listB = await ctx.http.get('/api/v1/orgs').set(auth(b.token));
    expect(listB.body).toEqual([]);
  });

  it('non-members get 404 on every org route (no existence oracle)', async () => {
    const a = await signUp(ctx, 'a');
    const mallory = await signUp(ctx, 'mallory');
    const org = await createOrg(ctx, a.token);
    for (const [method, path] of [
      ['get', `/api/v1/orgs/${org.id}`],
      ['get', `/api/v1/orgs/${org.id}/members`],
      ['patch', `/api/v1/orgs/${org.id}`],
      ['delete', `/api/v1/orgs/${org.id}`],
      ['post', `/api/v1/orgs/${org.id}/invitations`],
      ['get', `/api/v1/orgs/${org.id}/audit-logs`],
    ] as const) {
      const res = await ctx.http[method](path).set(auth(mallory.token)).send({ name: 'pwned', email: 'x@example.com' });
      expect(res.status, `${method} ${path}`).toBe(404);
    }
    const missing = await ctx.http.get('/api/v1/orgs/does-not-exist').set(auth(mallory.token));
    expect(missing.status).toBe(404);
    expect(await ctx.prisma.organization.findUnique({ where: { id: org.id } })).toMatchObject({ name: 'Acme' });
  });

  it('invitation flow: email must match, token single use, role applied', async () => {
    const owner = await signUp(ctx, 'owner');
    const org = await createOrg(ctx, owner.token);
    const invitee = await signUp(ctx, 'invitee');
    const other = await signUp(ctx, 'other');
    const inv = await ctx.http.post(`/api/v1/orgs/${org.id}/invitations`).set(auth(owner.token)).send({ email: invitee.email, role: 'VIEWER' });
    expect(inv.status).toBe(201);
    expect(inv.body.token).toBeTruthy();
    const stored = await ctx.prisma.invitation.findUniqueOrThrow({ where: { id: inv.body.id } });
    expect(stored.tokenHash).not.toBe(inv.body.token);

    expect((await ctx.http.post('/api/v1/invitations/accept').set(auth(other.token)).send({ token: inv.body.token })).status).toBe(403);
    const ok = await ctx.http.post('/api/v1/invitations/accept').set(auth(invitee.token)).send({ token: inv.body.token });
    expect(ok.status).toBe(200);
    expect(ok.body.role).toBe('VIEWER');
    expect((await ctx.http.post('/api/v1/invitations/accept').set(auth(invitee.token)).send({ token: inv.body.token })).status).toBe(404);
  });

  it('VIEWER can read but not write; MEMBER cannot administer', async () => {
    const owner = await signUp(ctx, 'owner');
    const org = await createOrg(ctx, owner.token);
    const viewer = await signUp(ctx, 'viewer');
    const member = await signUp(ctx, 'member');
    await ctx.prisma.membership.createMany({
      data: [
        { organizationId: org.id, userId: viewer.userId, role: 'VIEWER' },
        { organizationId: org.id, userId: member.userId, role: 'MEMBER' },
      ],
    });
    expect((await ctx.http.get(`/api/v1/orgs/${org.id}`).set(auth(viewer.token))).status).toBe(200);
    expect((await ctx.http.patch(`/api/v1/orgs/${org.id}`).set(auth(viewer.token)).send({ name: 'x' })).status).toBe(403);
    expect((await ctx.http.post(`/api/v1/orgs/${org.id}/invitations`).set(auth(member.token)).send({ email: 'z@example.com' })).status).toBe(403);
    expect((await ctx.http.patch(`/api/v1/orgs/${org.id}/members/${viewer.userId}`).set(auth(member.token)).send({ role: 'ADMIN' })).status).toBe(403);
    expect((await ctx.http.delete(`/api/v1/orgs/${org.id}`).set(auth(member.token))).status).toBe(403);
  });

  it('privilege escalation is blocked: admins cannot create or manage owners', async () => {
    const owner = await signUp(ctx, 'owner');
    const org = await createOrg(ctx, owner.token);
    const admin = await signUp(ctx, 'admin');
    await ctx.prisma.membership.create({ data: { organizationId: org.id, userId: admin.userId, role: 'ADMIN' } });
    expect((await ctx.http.patch(`/api/v1/orgs/${org.id}/members/${admin.userId}`).set(auth(admin.token)).send({ role: 'OWNER' })).status).toBe(403);
    expect((await ctx.http.patch(`/api/v1/orgs/${org.id}/members/${owner.userId}`).set(auth(admin.token)).send({ role: 'VIEWER' })).status).toBe(403);
    expect((await ctx.http.delete(`/api/v1/orgs/${org.id}/members/${owner.userId}`).set(auth(admin.token))).status).toBe(403);
    expect((await ctx.http.post(`/api/v1/orgs/${org.id}/invitations`).set(auth(admin.token)).send({ email: 'q@example.com', role: 'OWNER' })).status).toBe(400);
  });

  it('the last owner cannot be demoted or leave', async () => {
    const owner = await signUp(ctx, 'owner');
    const org = await createOrg(ctx, owner.token);
    expect((await ctx.http.patch(`/api/v1/orgs/${org.id}/members/${owner.userId}`).set(auth(owner.token)).send({ role: 'ADMIN' })).status).toBe(400);
    expect((await ctx.http.delete(`/api/v1/orgs/${org.id}/members/${owner.userId}`).set(auth(owner.token))).status).toBe(400);
  });

  it('records audit log entries for membership changes', async () => {
    const owner = await signUp(ctx, 'owner');
    const org = await createOrg(ctx, owner.token);
    await ctx.http.post(`/api/v1/orgs/${org.id}/invitations`).set(auth(owner.token)).send({ email: 'n@example.com' });
    const log = await ctx.http.get(`/api/v1/orgs/${org.id}/audit-logs`).set(auth(owner.token));
    expect(log.status).toBe(200);
    expect(log.body.items.map((i: { action: string }) => i.action)).toEqual(['invitation.created', 'organization.created']);
  });
});

describe('platform', () => {
  it('health reports database and redis', async () => {
    const res = await ctx.http.get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body.checks.database.status).toBe('up');
    expect(res.body.checks.redis.status).toBe('up');
  });

  it('unknown routes and malformed JSON return problem+json', async () => {
    const u = await signUp(ctx);
    const res = await ctx.http.get('/api/v1/nope').set(auth(u.token));
    expect(res.status).toBe(404);
    expect(res.headers['content-type']).toContain('application/problem+json');
    const bad = await ctx.http.post('/api/v1/auth/login').set('content-type', 'application/json').send('{"email":');
    expect(bad.status).toBe(400);
    expect(bad.body).not.toHaveProperty('stack');
  });

  it('serves the OpenAPI document', async () => {
    const res = await ctx.http.get('/api/openapi.json');
    expect(res.status).toBe(200);
    expect(res.body.paths['/api/v1/auth/login']).toBeTruthy();
  });
});
