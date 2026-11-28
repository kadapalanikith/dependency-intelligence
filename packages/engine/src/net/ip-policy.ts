import ipaddr from 'ipaddr.js';

/**
 * Destination policy for user-supplied URLs. Allow-list approach: an address is permitted only
 * if ipaddr.js classifies it as global `unicast` after unwrapping IPv4-mapped IPv6. Everything
 * else (private, loopback, link-local incl. cloud metadata 169.254.169.254, CGNAT, multicast,
 * reserved, documentation, benchmarking, NAT64, 6to4, Teredo, ULA incl. fd00:ec2::254, ...) is
 * rejected.
 */
export function isPublicAddress(address: string): boolean {
  let parsed: ipaddr.IPv4 | ipaddr.IPv6;
  try {
    parsed = ipaddr.parse(stripBrackets(address).split('%')[0]!);
  } catch {
    return false;
  }
  if (parsed.kind() === 'ipv6') {
    const v6 = parsed as ipaddr.IPv6;
    if (v6.isIPv4MappedAddress()) parsed = v6.toIPv4Address();
  }
  if (parsed.range() !== 'unicast') return false;

  // Ranges that ipaddr.js may report as unicast but that must never be reachable.
  if (parsed.kind() === 'ipv4') {
    const extra: [string, number][] = [
      ['0.0.0.0', 8],
      ['192.0.0.0', 24], // IETF protocol assignments
      ['198.18.0.0', 15], // benchmarking
      ['100.64.0.0', 10], // CGNAT (incl. 100.100.100.200 Alibaba metadata)
      ['240.0.0.0', 4],
    ];
    return !extra.some(([net, bits]) => parsed.match(ipaddr.parse(net), bits));
  }
  // IPv6: only 2000::/3 is globally routed unicast.
  return parsed.match(ipaddr.parse('2000::'), 3);
}

export const BLOCKED_HOSTNAMES = [
  /^localhost$/i,
  /\.localhost$/i,
  /\.local$/i,
  /\.internal$/i,
  /\.intranet$/i,
  /\.lan$/i,
  /\.home\.arpa$/i,
  /^metadata$/i,
  /^metadata\.google\.internal$/i,
  /^instance-data(\.ec2\.internal)?$/i,
];

export function stripBrackets(host: string): string {
  return host.startsWith('[') && host.endsWith(']') ? host.slice(1, -1) : host;
}

export function isIpLiteral(host: string): boolean {
  return ipaddr.isValid(stripBrackets(host));
}

export class BlockedDestinationError extends Error {
  readonly code = 'BLOCKED_DESTINATION';
  constructor(reason: string) {
    super(`Destination blocked: ${reason}`);
  }
}

export interface UrlPolicyOptions {
  /** Extra ports beyond 80/443. */
  allowedPorts?: number[];
  /** Test-only: permit private and loopback addresses. Never enabled in production. */
  allowPrivateNetworks?: boolean;
  /** Override the address predicate (tests only). Defaults to isPublicAddress. */
  addressPolicy?: (address: string) => boolean;
}

/**
 * Synchronous checks that need no DNS: scheme, credentials, port, hostname deny-list and IP
 * literals. Throws BlockedDestinationError.
 */
export function assertUrlAllowed(raw: string | URL, opts: UrlPolicyOptions = {}): URL {
  let url: URL;
  try {
    url = typeof raw === 'string' ? new URL(raw) : raw;
  } catch {
    throw new BlockedDestinationError('invalid URL');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new BlockedDestinationError(`scheme ${url.protocol} not allowed`);
  }
  if (url.username || url.password) throw new BlockedDestinationError('credentials in URL');
  const port = url.port ? Number(url.port) : url.protocol === 'https:' ? 443 : 80;
  const ports = new Set([80, 443, ...(opts.allowedPorts ?? [])]);
  if (!ports.has(port)) throw new BlockedDestinationError(`port ${port} not allowed`);

  // Trailing dots denote the DNS root ("localhost." === "localhost"); strip before matching.
  const host = stripBrackets(url.hostname).replace(/\.+$/, '');
  if (!host) throw new BlockedDestinationError('empty host');
  if (opts.allowPrivateNetworks) return url;
  if (BLOCKED_HOSTNAMES.some((re) => re.test(host))) {
    throw new BlockedDestinationError(`hostname ${host} is internal`);
  }
  if (isIpLiteral(host) && !(opts.addressPolicy ?? isPublicAddress)(host)) {
    throw new BlockedDestinationError(`address ${host} is not public`);
  }
  if (!host.includes('.') && !isIpLiteral(host)) {
    throw new BlockedDestinationError('single-label hostnames are not allowed');
  }
  return url;
}
