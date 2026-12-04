import { describe, expect, it, vi } from 'vitest';
import { ApiError, createApiClient } from './index.js';

type Call = [string, RequestInit & { headers: Record<string, string> }];
function client(responses: Response[], over: Partial<Parameters<typeof createApiClient>[0]> = {}) {
  let token: string | null = 'old';
  const fetch = vi.fn(async () => responses.shift()!);
  const refresh = vi.fn(async () => (token = 'new'));
  const api = createApiClient({ baseUrl: 'https://x.test/api/v1', client: 'mobile', getAccessToken: () => token, refresh, fetch: fetch as never, ...over });
  return { api, fetch, refresh, calls: fetch.mock.calls as unknown as Call[] };
}
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });

describe('api client', () => {
  it('refreshes once on 401 and retries with the new token', async () => {
    const c = client([json({}, 401), json([{ id: 'o1' }])]);
    expect(await c.api.organizations.list()).toEqual([{ id: 'o1' }]);
    expect(c.refresh).toHaveBeenCalledTimes(1);
    expect(c.calls.map(([, i]) => i.headers.authorization)).toEqual(['Bearer old', 'Bearer new']);
  });

  it('does not loop when the retried request is also rejected', async () => {
    const c = client([json({ title: 'Unauthorized', status: 401 }, 401), json({ title: 'Unauthorized', status: 401 }, 401)]);
    await expect(c.api.organizations.list()).rejects.toMatchObject({ status: 401 });
    expect(c.refresh).toHaveBeenCalledTimes(1);
  });

  it('never refreshes for auth endpoints, so a wrong password is reported as is', async () => {
    const c = client([json({ title: 'Unauthorized', status: 401, detail: 'Invalid email or password' }, 401)]);
    await expect(c.api.auth.login({ email: 'a@b.co', password: 'x' })).rejects.toThrow('Invalid email or password');
    expect(c.refresh).not.toHaveBeenCalled();
  });

  it('gives up when refresh yields no token', async () => {
    const c = client([json({ title: 'Unauthorized', status: 401 }, 401)], { refresh: async () => null });
    await expect(c.api.organizations.list()).rejects.toBeInstanceOf(ApiError);
    expect(c.fetch).toHaveBeenCalledTimes(1);
  });

  it.each([202, 204])('treats %i as success without a body', async (status) => {
    expect(await client([new Response(null, { status })]).api.auth.forgotPassword('a@b.co')).toBeUndefined();
  });

  it('keeps problem details, and survives an error with no body', async () => {
    await expect(client([json({ title: 'Bad', status: 400, errors: [{ path: 'name', message: 'Too short' }] }, 400)]).api.organizations.create({ name: '' } as never)).rejects.toMatchObject({ problem: { errors: [{ path: 'name' }] } });
    await expect(client([new Response('', { status: 502, statusText: 'Bad Gateway' })]).api.organizations.list()).rejects.toMatchObject({ status: 502, message: 'Bad Gateway' });
  });

  it('reports a non-JSON gateway error as an ApiError with its status', async () => {
    await expect(client([new Response('<html>502</html>', { status: 502, statusText: 'Bad Gateway' })]).api.organizations.list()).rejects.toMatchObject({ status: 502 });
  });

  it('escapes organization ids and drops empty query values', async () => {
    const c = client([json({ items: [] })]);
    await c.api.dependencies.list('a/../b', { q: 'x&y', projectId: undefined, page: 2, sort: '' });
    expect(c.calls[0]![0]).toBe('https://x.test/api/v1/orgs/a%2F..%2Fb/dependencies?q=x%26y&page=2');
  });

  it('sends cookies only from the web client', async () => {
    const m = client([json([])]);
    const w = client([json([])], { client: 'web' });
    await m.api.organizations.list();
    await w.api.organizations.list();
    expect([m.calls[0]![1].credentials, w.calls[0]![1].credentials]).toEqual(['omit', 'include']);
  });
});
