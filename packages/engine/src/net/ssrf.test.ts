import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { assertUrlAllowed, BlockedDestinationError, isPublicAddress } from './ip-policy.js';
import { resolvePublic, safeFetch, validateDestination } from './safe-fetch.js';

describe('isPublicAddress', () => {
  it.each([
    '127.0.0.1',
    '127.1.2.3',
    '10.0.0.1',
    '172.16.0.1',
    '172.31.255.255',
    '192.168.1.1',
    '169.254.169.254', // AWS/GCP/Azure metadata
    '100.100.100.200', // Alibaba metadata (CGNAT)
    '100.64.0.1',
    '0.0.0.0',
    '0.1.2.3',
    '192.0.0.1',
    '192.0.2.1',
    '198.18.0.1',
    '198.51.100.1',
    '203.0.113.1',
    '224.0.0.1',
    '240.0.0.1',
    '255.255.255.255',
    '::',
    '::1',
    '::ffff:127.0.0.1', // IPv4-mapped loopback
    '::ffff:169.254.169.254',
    '::ffff:7f00:1',
    'fc00::1',
    'fd00:ec2::254', // AWS IPv6 metadata
    'fe80::1',
    'ff02::1',
    '2001:db8::1',
    '64:ff9b::7f00:1', // NAT64 to 127.0.0.1
    '2002:7f00:1::', // 6to4 embedding 127.0.0.1
    '2001::1', // Teredo
    'not-an-ip',
  ])('rejects %s', (addr) => {
    expect(isPublicAddress(addr)).toBe(false);
  });

  it.each(['8.8.8.8', '1.1.1.1', '93.184.215.14', '2606:4700:4700::1111', '::ffff:8.8.8.8'])('allows %s', (addr) => {
    expect(isPublicAddress(addr)).toBe(true);
  });
});

describe('assertUrlAllowed', () => {
  it.each([
    'http://localhost/',
    'http://LOCALHOST./',
    'http://foo.localhost/',
    'http://metadata.google.internal/computeMetadata/v1/',
    'http://service.internal/',
    'http://printer.local/',
    'http://127.0.0.1/',
    'http://2130706433/', // decimal 127.0.0.1
    'http://0x7f.0.0.1/', // hex octet
    'http://0177.0.0.1/', // octal octet
    'http://127.1/',
    'http://[::1]/',
    'http://[::ffff:127.0.0.1]/',
    'http://169.254.169.254/latest/meta-data/',
    'http://[fd00:ec2::254]/',
    'http://10.0.0.5/',
    'http://intranet/',
    'ftp://example.com/',
    'file:///etc/passwd',
    'gopher://example.com/',
    'http://user:pass@example.com/',
    'http://example.com:22/',
    'http://example.com:6379/',
  ])('blocks %s', (url) => {
    expect(() => assertUrlAllowed(url)).toThrow(BlockedDestinationError);
  });

  it('allows ordinary public URLs', () => {
    expect(assertUrlAllowed('https://api.stripe.com/healthcheck').hostname).toBe('api.stripe.com');
    expect(assertUrlAllowed('http://example.com:8443/', { allowedPorts: [8443] }).port).toBe('8443');
  });

  it('LOCALHOST. with trailing dot is normalised and still blocked', () => {
    expect(() => assertUrlAllowed('http://localhost./')).toThrow(BlockedDestinationError);
  });
});

describe('resolvePublic (DNS validation)', () => {
  it('blocks hostnames resolving to private addresses', async () => {
    const resolver = async () => [{ address: '10.1.2.3', family: 4 }];
    await expect(resolvePublic('evil.example.com', { resolver })).rejects.toBeInstanceOf(BlockedDestinationError);
  });

  it('blocks when ANY record is private (mixed A records)', async () => {
    const resolver = async () => [
      { address: '93.184.215.14', family: 4 },
      { address: '127.0.0.1', family: 4 },
    ];
    await expect(resolvePublic('mixed.example.com', { resolver })).rejects.toBeInstanceOf(BlockedDestinationError);
  });

  it('blocks AAAA records pointing at IPv4-mapped metadata', async () => {
    const resolver = async () => [{ address: '::ffff:169.254.169.254', family: 6 }];
    await expect(resolvePublic('v6.example.com', { resolver })).rejects.toBeInstanceOf(BlockedDestinationError);
  });

  it('accepts all-public answers', async () => {
    const resolver = async () => [{ address: '93.184.215.14', family: 4 }];
    await expect(resolvePublic('ok.example.com', { resolver })).resolves.toHaveLength(1);
  });

  it('validateDestination combines syntax and DNS checks', async () => {
    const resolver = async () => [{ address: '192.168.0.10', family: 4 }];
    await expect(validateDestination('https://rebind.example.com/', { resolver })).rejects.toBeInstanceOf(
      BlockedDestinationError,
    );
  });
});

describe('safeFetch against a real local server', () => {
  let server: http.Server;
  let port: number;
  const hits: string[] = [];

  beforeAll(async () => {
    server = http.createServer((req, res) => {
      hits.push(`${req.method} ${req.url}`);
      if (req.url === '/redirect-to-metadata') {
        res.writeHead(302, { location: 'http://169.254.169.254/latest/meta-data/' });
        return res.end();
      }
      if (req.url === '/redirect-to-private-host') {
        res.writeHead(302, { location: `http://127.0.0.2:${port}/secret` });
        return res.end();
      }
      if (req.url === '/redirect-ok') {
        res.writeHead(301, { location: '/ok' });
        return res.end();
      }
      if (req.url === '/loop') {
        res.writeHead(302, { location: '/loop' });
        return res.end();
      }
      if (req.url === '/slow') {
        setTimeout(() => res.end('late'), 2000);
        return;
      }
      if (req.url === '/big') {
        res.writeHead(200);
        return res.end('x'.repeat(200_000));
      }
      if (req.url === '/500') {
        res.writeHead(500);
        return res.end();
      }
      res.writeHead(200, { 'content-type': 'text/plain' });
      res.end('ok');
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    port = (server.address() as AddressInfo).port;
  });
  afterAll(() => new Promise<void>((r) => server.close(() => r())));

  const base = () => `http://127.0.0.1:${port}`;
  /** Treat only 127.0.0.1 as "public" so we can exercise redirect re-validation locally. */
  const policy = () => ({ allowedPorts: [port], addressPolicy: (a: string) => a === '127.0.0.1' });

  it('blocks loopback with default policy before any request is made', async () => {
    const before = hits.length;
    const r = await safeFetch(`${base()}/ok`, { allowedPorts: [port] });
    expect(r.outcome).toBe('BLOCKED');
    expect(hits.length).toBe(before);
  });

  it('succeeds and measures latency when destination is permitted', async () => {
    const r = await safeFetch(`${base()}/ok`, policy());
    expect(r.outcome).toBe('SUCCESS');
    expect(r.httpStatus).toBe(200);
    expect(r.latencyMs).toBeGreaterThanOrEqual(0);
  });

  it('re-validates redirect targets: redirect to metadata endpoint is blocked', async () => {
    const r = await safeFetch(`${base()}/redirect-to-metadata`, policy());
    expect(r.outcome).toBe('BLOCKED');
    expect(r.redirects).toBe(1);
  });

  it('re-validates redirect targets: redirect to another private address is blocked', async () => {
    const before = hits.filter((h) => h.includes('/secret')).length;
    const r = await safeFetch(`${base()}/redirect-to-private-host`, policy());
    expect(r.outcome).toBe('BLOCKED');
    expect(hits.filter((h) => h.includes('/secret')).length).toBe(before);
  });

  it('follows permitted relative redirects', async () => {
    const r = await safeFetch(`${base()}/redirect-ok`, policy());
    expect(r).toMatchObject({ outcome: 'SUCCESS', httpStatus: 200, redirects: 1 });
  });

  it('stops after the redirect limit and reports the 3xx', async () => {
    const r = await safeFetch(`${base()}/loop`, { ...policy(), maxRedirects: 3 });
    expect(r.httpStatus).toBe(302);
    expect(r.redirects).toBe(3);
  });

  it('classifies timeouts', async () => {
    const r = await safeFetch(`${base()}/slow`, { ...policy(), timeoutMs: 300 });
    expect(r.outcome).toBe('TIMEOUT');
  });

  it('reports HTTP errors as successful requests with a status code', async () => {
    const r = await safeFetch(`${base()}/500`, policy());
    expect(r).toMatchObject({ outcome: 'SUCCESS', httpStatus: 500 });
  });

  it('caps body size when reading bodies', async () => {
    const r = await safeFetch(`${base()}/big`, { ...policy(), readBody: true, maxBodyBytes: 1000 });
    expect(r.outcome).not.toBe('SUCCESS');
  });

  it('only GET/HEAD are sent', async () => {
    await safeFetch(`${base()}/ok`, { ...policy(), method: 'HEAD' });
    expect(hits.at(-1)).toBe('HEAD /ok');
  });

  it('DNS rebinding: socket-level lookup is validated (hostname resolving to loopback is blocked at connect)', async () => {
    // First "pre-flight" answer is public; the connection-time answer is private. Because the
    // agent validates inside its own lookup, the private answer is refused.
    let calls = 0;
    const resolver = async () => (calls++ === 0 ? [{ address: '93.184.215.14', family: 4 }] : [{ address: '127.0.0.1', family: 4 }]);
    await expect(validateDestination(`http://rebind.test.example:${port}/`, { allowedPorts: [port], resolver })).resolves.toBeTruthy();
    const r = await safeFetch(`http://rebind.test.example:${port}/ok`, { allowedPorts: [port], resolver });
    expect(r.outcome).toBe('BLOCKED');
  });

  it('classifies DNS failures', async () => {
    const r = await safeFetch('https://does-not-exist.invalid/', {
      resolver: async () => {
        throw Object.assign(new Error('getaddrinfo ENOTFOUND'), { code: 'ENOTFOUND' });
      },
    });
    expect(r.outcome).toBe('DNS_FAILURE');
  });

  it('classifies connection refused', async () => {
    const closed = http.createServer();
    await new Promise<void>((r) => closed.listen(0, '127.0.0.1', r));
    const p = (closed.address() as AddressInfo).port;
    await new Promise<void>((r) => closed.close(() => r()));
    const r = await safeFetch(`http://127.0.0.1:${p}/`, { allowedPorts: [p], addressPolicy: () => true });
    expect(r.outcome).toBe('CONNECTION_FAILURE');
  });
});
