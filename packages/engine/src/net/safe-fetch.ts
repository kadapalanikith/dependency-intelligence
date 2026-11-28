import dns from 'node:dns';
import type { LookupAddress } from 'node:dns';
import { Agent, request } from 'undici';
import type { CheckOutcome, HttpCheckMethod } from '@di/shared-types';
import {
  assertUrlAllowed,
  BlockedDestinationError,
  isIpLiteral,
  isPublicAddress,
  stripBrackets,
  type UrlPolicyOptions,
} from './ip-policy.js';

export type Resolver = (hostname: string) => Promise<LookupAddress[]>;

const systemResolver: Resolver = (hostname) => dns.promises.lookup(hostname, { all: true, verbatim: true });

/**
 * Resolve a hostname and require that *every* returned address is public. Rejecting when any
 * record is private prevents an attacker mixing public and private records.
 */
export async function resolvePublic(
  hostname: string,
  opts: UrlPolicyOptions & { resolver?: Resolver } = {},
): Promise<LookupAddress[]> {
  const host = stripBrackets(hostname);
  const allowed = opts.addressPolicy ?? isPublicAddress;
  if (isIpLiteral(host)) {
    if (!opts.allowPrivateNetworks && !allowed(host)) {
      throw new BlockedDestinationError(`address ${host} is not public`);
    }
    return [{ address: host, family: host.includes(':') ? 6 : 4 }];
  }
  const addresses = await (opts.resolver ?? systemResolver)(host);
  if (addresses.length === 0) throw Object.assign(new Error(`no addresses for ${host}`), { code: 'ENOTFOUND' });
  if (!opts.allowPrivateNetworks) {
    const bad = addresses.find((a) => !allowed(a.address));
    if (bad) throw new BlockedDestinationError(`${host} resolves to non-public address ${bad.address}`);
  }
  return addresses;
}

/** Full pre-flight validation (syntax + DNS). Used by the API at write time. */
export async function validateDestination(
  raw: string,
  opts: UrlPolicyOptions & { resolver?: Resolver } = {},
): Promise<{ url: URL; addresses: string[] }> {
  const url = assertUrlAllowed(raw, opts);
  const addrs = await resolvePublic(url.hostname, opts);
  return { url, addresses: addrs.map((a) => a.address) };
}

type LookupCb = (err: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void;

/**
 * An undici Agent whose sockets resolve DNS through `resolvePublic`. Because validation runs
 * inside the socket's own lookup, the address that is checked is exactly the address that is
 * connected to — a DNS rebinding answer cannot slip in between check and connect.
 */
export function createSafeAgent(opts: UrlPolicyOptions & { resolver?: Resolver; connectTimeoutMs?: number } = {}) {
  const lookup = (hostname: string, options: { all?: boolean } | number | undefined, cb: LookupCb) => {
    resolvePublic(hostname, opts).then(
      (addrs) => {
        if (typeof options === 'object' && options?.all) cb(null, addrs);
        else cb(null, addrs[0]!.address, addrs[0]!.family);
      },
      (err: NodeJS.ErrnoException) => cb(err, ''),
    );
  };
  return new Agent({
    connect: { lookup: lookup as never, timeout: opts.connectTimeoutMs ?? 5000 },
    keepAliveTimeout: 1,
    keepAliveMaxTimeout: 1,
    pipelining: 0,
  });
}

export interface SafeFetchOptions extends UrlPolicyOptions {
  method?: HttpCheckMethod;
  timeoutMs?: number;
  maxRedirects?: number;
  /** Maximum response bytes read; remaining body is discarded. */
  maxBodyBytes?: number;
  headers?: Record<string, string>;
  resolver?: Resolver;
  /** Return up to maxBodyBytes of body text (used for status-page JSON). */
  readBody?: boolean;
}

export interface SafeFetchResult {
  outcome: CheckOutcome;
  httpStatus: number | null;
  latencyMs: number | null;
  finalUrl: string;
  redirects: number;
  error: string | null;
  body?: string;
}

const ALLOWED_HEADERS = new Set(['accept', 'user-agent', 'accept-language']);
const USER_AGENT = 'DependencyIntelligence-Monitor/1.0 (+https://github.com/kadapalanikith/dependency-intelligence)';

/**
 * Perform a single safe, non-mutating HTTP request with SSRF protection, manual redirect
 * handling (each hop re-validated), timeouts and a body cap. Never throws; failures are
 * returned as classified outcomes.
 */
export async function safeFetch(rawUrl: string, options: SafeFetchOptions = {}): Promise<SafeFetchResult> {
  const method = options.method ?? 'GET';
  const timeoutMs = options.timeoutMs ?? 10_000;
  const maxRedirects = options.maxRedirects ?? 3;
  const maxBody = options.maxBodyBytes ?? 64 * 1024;
  const agent = createSafeAgent({ ...options, connectTimeoutMs: Math.min(timeoutMs, 5000) });
  const headers: Record<string, string> = { 'user-agent': USER_AGENT, accept: '*/*' };
  for (const [k, v] of Object.entries(options.headers ?? {})) {
    if (ALLOWED_HEADERS.has(k.toLowerCase())) headers[k.toLowerCase()] = v;
  }

  let current = rawUrl;
  let redirects = 0;
  const started = performance.now();
  const signal = AbortSignal.timeout(timeoutMs);
  try {
    for (;;) {
      const url = assertUrlAllowed(current, options);
      const res = await request(url, {
        method,
        headers,
        dispatcher: agent,
        signal,
        headersTimeout: timeoutMs,
        bodyTimeout: timeoutMs,
      });
      const latencyMs = Math.round(performance.now() - started);
      const location = res.headers['location'];
      if (res.statusCode >= 300 && res.statusCode < 400 && location && redirects < maxRedirects) {
        await res.body.dump();
        current = new URL(Array.isArray(location) ? location[0]! : location, url).toString();
        redirects++;
        continue;
      }
      let body: string | undefined;
      if (options.readBody && method !== 'HEAD') {
        body = await readCapped(res.body, maxBody);
      } else {
        await res.body.dump({ limit: maxBody }).catch(() => undefined);
      }
      return {
        outcome: 'SUCCESS',
        httpStatus: res.statusCode,
        latencyMs,
        finalUrl: url.toString(),
        redirects,
        error: null,
        ...(body !== undefined ? { body } : {}),
      };
    }
  } catch (err) {
    return {
      outcome: classifyError(err),
      httpStatus: null,
      latencyMs: null,
      finalUrl: current,
      redirects,
      error: describeError(err),
    };
  } finally {
    agent.close().catch(() => undefined);
  }
}

async function readCapped(body: AsyncIterable<Buffer>, max: number): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of body) {
    size += chunk.length;
    if (size > max) throw Object.assign(new Error(`response exceeded ${max} bytes`), { code: 'BODY_TOO_LARGE' });
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

const TLS_CODES = /^(ERR_TLS_|ERR_SSL_|CERT_|UNABLE_TO_|DEPTH_ZERO|SELF_SIGNED|HOSTNAME_MISMATCH|ERR_OSSL)/;

export function classifyError(err: unknown): CheckOutcome {
  if (err instanceof BlockedDestinationError) return 'BLOCKED';
  const e = err as { code?: string; name?: string; cause?: unknown };
  if (e?.cause && e.cause !== err) {
    const inner = classifyError(e.cause);
    if (inner !== 'CONNECTION_FAILURE') return inner;
  }
  const code = e?.code ?? '';
  if (e?.name === 'TimeoutError' || e?.name === 'AbortError') return 'TIMEOUT';
  if (code === 'BLOCKED_DESTINATION') return 'BLOCKED';
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN' || code === 'ENODATA' || code === 'ESERVFAIL') return 'DNS_FAILURE';
  if (TLS_CODES.test(code)) return 'TLS_FAILURE';
  if (code.startsWith('UND_ERR_CONNECT_TIMEOUT') || code === 'UND_ERR_HEADERS_TIMEOUT' || code === 'UND_ERR_BODY_TIMEOUT' || code === 'ETIMEDOUT') {
    return 'TIMEOUT';
  }
  return 'CONNECTION_FAILURE';
}

function describeError(err: unknown): string {
  const e = err as { code?: string; message?: string; cause?: { code?: string; message?: string } };
  const code = e?.code ?? e?.cause?.code;
  const msg = e?.cause?.message ?? e?.message ?? String(err);
  return (code ? `${code}: ${msg}` : msg).slice(0, 500);
}
