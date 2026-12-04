import type { Page } from '@playwright/test';
import type * as T from '@di/shared-types';

/**
 * Deterministic API fixtures for design review. Typed against the shared DTOs so they cannot
 * drift from the contract. All names are fictional sample data.
 */
export type Mode = 'data' | 'empty' | 'error' | 'loading';

const HOUR = 36e5;
const ago = (h: number) => new Date(Date.now() - h * HOUR).toISOString();
const page = <I>(items: I[]): T.Paginated<I> => ({ items, total: items.length, page: 1, pageSize: 50 });

const user: T.UserDto = { id: 'u1', email: 'mira@northwind.example', name: 'Mira Okafor', emailVerified: true, createdAt: ago(9000) };
const org: T.OrganizationDto = { id: 'o1', name: 'Northwind Payments', slug: 'northwind', role: 'OWNER', createdAt: ago(9000) };
const P = ['checkout-web', 'billing-worker', 'admin-portal', 'fraud-scoring', 'docs-site'];
const projects: T.ProjectDto[] = P.map((name, i) => ({ id: `p${i}`, name, slug: name, description: i === 0 ? 'Customer-facing checkout and payment links' : null, createdAt: ago(5000), counts: { repositories: 1 + (i % 2), dependencies: 412 - i * 70, services: 4 - Math.min(i, 3), openIncidents: [2, 1, 0, 0, 0][i]! } }));
const f = (key: string, label: string, points: number, evidence: string): T.RiskFactorDto => ({ key, label, points, evidence });
const risks: T.ProjectRiskDto[] = [
  { projectId: 'p0', projectName: P[0]!, score: 78, level: 'SEVERE', previousScore: 52, computedAt: ago(0.5), factors: [f('vulnerabilities', 'Known vulnerabilities', 45, 'GHSA-35jh-r3h4-6jhm (lodash), GHSA-9wv6-86v2-598j (path-to-regexp) and 3 more'), f('services', 'Service health', 20, 'Stripe API: confirmed outage'), f('provider', 'Provider incidents', 8, 'Stripe: Elevated API error rates'), f('deprecated', 'Deprecated packages', 5, 'request, har-validator')] },
  { projectId: 'p1', projectName: P[1]!, score: 49, level: 'ELEVATED', previousScore: 49, computedAt: ago(0.5), factors: [f('vulnerabilities', 'Known vulnerabilities', 29, 'GHSA-wf5p-g6vw-rhxx (axios)'), f('services', 'Service health', 12, 'SendGrid: degraded'), f('majorBehind', 'Major versions behind', 8, '8 packages are at least one major version behind')] },
  { projectId: 'p2', projectName: P[2]!, score: 27, level: 'ELEVATED', previousScore: 31, computedAt: ago(0.5), factors: [f('vulnerabilities', 'Known vulnerabilities', 17, 'GHSA-35jh-r3h4-6jhm (lodash)'), f('deprecated', 'Deprecated packages', 10, 'request, node-sass, tslint')] },
  { projectId: 'p3', projectName: P[3]!, score: 14, level: 'GUARDED', previousScore: null, computedAt: ago(0.5), factors: [f('majorBehind', 'Major versions behind', 14, '14 packages are at least one major version behind')] },
  { projectId: 'p4', projectName: P[4]!, score: 0, level: 'LOW', previousScore: 0, computedAt: ago(0.5), factors: [] },
];
const advisory = (id: string, sourceId: string, severity: T.Severity, cvss: number | null, summary: string, malicious = false): T.AdvisoryDto => ({ id, sourceId, source: 'GHSA', aliases: ['CVE-2021-23337'], summary, details: 'Versions prior to 4.17.21 are vulnerable to command injection via the template function.\n\nUpgrade to 4.17.21 or later.', severity, cvssScore: cvss, cvssVector: cvss ? 'CVSS:3.1/AV:N/AC:L/PR:H/UI:N/S:U/C:H/I:H/A:H' : null, malicious, publishedAt: ago(800), modifiedAt: ago(300), withdrawnAt: null, references: [{ type: 'WEB', url: 'https://github.com/advisories/GHSA-35jh-r3h4-6jhm' }, { type: 'FIX', url: 'https://github.com/lodash/lodash/commit/3469357cff396a26c363f8c1b5a91dde28ba4b1c' }], ingestedAt: ago(200) });
const advs = [
  advisory('a1', 'GHSA-35jh-r3h4-6jhm', 'HIGH', 7.2, 'Command injection in lodash'),
  advisory('a2', 'GHSA-9wv6-86v2-598j', 'CRITICAL', 9.1, 'Regular expression denial of service in path-to-regexp'),
  advisory('a3', 'GHSA-wf5p-g6vw-rhxx', 'MODERATE', 6.5, 'Axios cross-site request forgery vulnerability'),
  advisory('a4', 'MAL-2026-1187', 'UNRATED', null, 'Malicious code in colour-stringz', true),
  advisory('a5', 'GHSA-f5x3-32g6-xq36', 'LOW', 3.1, 'Denial of service while parsing a tar file'),
];
const pk = ['lodash', 'path-to-regexp', 'axios', 'colour-stringz', 'tar'];
const findings: T.VulnerabilityFindingDto[] = advs.map((a, i) => ({ advisory: a, ecosystem: 'npm', packageName: pk[i]!, installedVersion: ['4.17.20', '0.1.7', '0.27.2', '1.0.1', '6.1.11'][i]!, affectedRanges: ['<4.17.21'], patchedVersions: i === 3 ? [] : [['4.17.21'], ['0.1.10'], ['1.6.0'], [], ['6.2.1']][i]!, dependencyId: `d${i}`, projectId: 'p0', projectName: P[i % 3]!, repositoryFullName: 'northwind/checkout' }));
const dep = (i: number, name: string, installed: string | null, latest: string | null, sev: T.Severity | null, n = 0): T.DependencyDto => ({ id: `d${i}`, projectId: 'p0', projectName: P[i % 4]!, ecosystem: i === 5 ? 'PyPI' : 'npm', name, installedVersion: installed, declaredConstraint: installed ? `^${installed}` : '>=2.0', direct: i % 3 !== 1, source: i === 6 ? 'MANUAL' : 'SCAN', manifestPath: 'apps/web/pnpm-lock.yaml', repositoryFullName: 'northwind/checkout', scanId: 'sc1', latestVersion: latest, deprecated: i === 7, vulnerabilityCount: n, maxSeverity: sev, updatedAt: ago(3 + i) });
const deps = [dep(0, 'lodash', '4.17.20', '4.17.21', 'HIGH', 2), dep(1, 'path-to-regexp', '0.1.7', '8.2.0', 'CRITICAL', 1), dep(2, 'axios', '0.27.2', '1.12.2', 'MODERATE', 3), dep(3, '@tanstack/react-query-persist-client', '5.90.2', '5.90.2', null), dep(4, 'tar', '6.1.11', '7.5.1', 'LOW', 1), dep(5, 'requests', null, '2.32.5', null), dep(6, 'colour-stringz', '1.0.1', null, 'UNRATED', 1), dep(7, 'request', '2.88.2', '2.88.2', null)];
const svc = (i: number, name: string, status: T.HealthStatus, reason: string, env: T.Environment = 'PRODUCTION'): T.ServiceDto => ({ id: `s${i}`, projectId: 'p0', projectName: P[i % 3]!, name, category: 'API', environment: env, endpoint: 'https://api.example.com/health', documentationUrl: null, providerSlug: i === 0 ? 'stripe' : null, monitoringEnabled: i !== 6, checkMethod: 'GET', intervalSeconds: 300, timeoutMs: 10000, expectedStatusMin: 200, expectedStatusMax: 399, degradedLatencyMs: 800, status, statusReason: reason, lastCheckedAt: ago(0.05), createdAt: ago(4000) });
const services = [svc(0, 'Stripe API', 'CONFIRMED_OUTAGE', '3 consecutive checks failed, corroborated by the provider.'), svc(1, 'SendGrid', 'DEGRADED', 'Average latency above 800 ms.'), svc(2, 'Auth0 tenant', 'HEALTHY', 'Checks passing.'), svc(3, 'Aurora primary', 'HEALTHY', 'Checks passing.'), svc(4, 'OpenAI API', 'SUSPECTED_OUTAGE', '2 consecutive checks failed.'), svc(5, 'Cloudflare R2', 'MAINTENANCE', 'Provider maintenance window.'), svc(6, 'Legacy SFTP', 'UNKNOWN', 'No observations yet.', 'STAGING')];
const series = Array.from({ length: 48 }, (_, i) => ({ bucketStart: ago(24 - i / 2), avgLatencyMs: i === 30 || i === 31 ? null : Math.round(240 + 120 * Math.sin(i / 5) + (i > 40 ? 420 : 0)), checks: i === 12 ? 0 : 6, failures: i === 30 || i === 31 ? 6 : i > 44 ? 3 : 0 }));
const metrics: T.ServiceMetricsDto = { windowHours: 24, sampleCount: 282, uptimePercent: 92.55, failureRatePercent: 7.45, avgLatencyMs: 301, p50LatencyMs: 268, p95LatencyMs: 741, p99LatencyMs: 902, series };
const checks: T.HealthCheckDto[] = Array.from({ length: 6 }, (_, i) => ({ id: `c${i}`, checkedAt: ago(i / 12), outcome: i < 3 ? 'TIMEOUT' : 'SUCCESS', httpStatus: i < 3 ? null : 200, latencyMs: i < 3 ? null : 284 + i, error: i < 3 ? 'No response within 10000 ms' : null }));
const incident = (i: number, title: string, kind: T.IncidentKind, status: T.IncidentStatus, severity: T.Severity, open: number, res: number | null): T.IncidentDto => ({ id: `i${i}`, kind, status, severity, title, summary: 'Payment confirmation calls are failing for a share of customers.', serviceId: kind === 'OUTAGE' ? 's0' : null, advisoryId: kind === 'VULNERABILITY' ? 'a2' : null, providerIncidentId: null, openedAt: ago(open), resolvedAt: res === null ? null : ago(res), affectedProjects: projects.slice(0, 1 + (i % 3)).map(({ id, name }) => ({ id, name })), events: [{ id: 'e1', at: ago(open), type: 'OPENED', message: 'Two consecutive checks to Stripe API failed.' }, { id: 'e2', at: ago(open * 0.8), type: 'STATUS_CHANGED', message: 'A third check failed. Outage confirmed.' }, { id: 'e3', at: ago(open * 0.3), type: 'PROVIDER_UPDATE', message: 'Stripe reports elevated API error rates.' }] });
const incidents = [incident(0, 'Stripe API outage', 'OUTAGE', 'OPEN', 'CRITICAL', 2.2, null), incident(1, 'Critical advisory in path-to-regexp', 'VULNERABILITY', 'OPEN', 'CRITICAL', 31, null), incident(2, 'SendGrid responding slowly', 'DEGRADATION', 'MONITORING', 'MODERATE', 9, null), incident(3, 'OpenAI elevated error rates', 'PROVIDER', 'RESOLVED', 'HIGH', 70, 58), incident(4, 'Auth0 tenant outage', 'OUTAGE', 'RESOLVED', 'HIGH', 112, 108)];
const empty0 = { CRITICAL: 0, HIGH: 0, MODERATE: 0, LOW: 0, UNRATED: 0 };
const noSvc = { HEALTHY: 0, DEGRADED: 0, SUSPECTED_OUTAGE: 0, CONFIRMED_OUTAGE: 0, UNKNOWN: 0, MAINTENANCE: 0 };
const overview: T.OverviewDto = { projects: 5, dependencies: 1428, services: 7, servicesByStatus: { HEALTHY: 2, DEGRADED: 1, SUSPECTED_OUTAGE: 1, CONFIRMED_OUTAGE: 1, UNKNOWN: 1, MAINTENANCE: 1 }, vulnerabilitiesBySeverity: { CRITICAL: 3, HIGH: 11, MODERATE: 18, LOW: 6, UNRATED: 1 }, openIncidents: 3, activeProviderIncidents: 1, topRisks: risks, recentIncidents: incidents };
const provider: T.ProviderIncidentDto = { id: 'pi1', providerSlug: 'stripe', providerName: 'Stripe', externalId: 'x', title: 'Elevated API error rates', status: 'INVESTIGATING', impact: 'major', components: ['API'], startedAt: ago(2), resolvedAt: null, url: 'https://status.example.com', source: 'statuspage' };
const repos: T.RepositoryDto[] = [0, 1, 2].map((i) => ({ id: `r${i}`, fullName: ['northwind/checkout', 'northwind/billing', 'northwind/admin'][i]!, defaultBranch: 'main', private: i < 2, htmlUrl: '', projectId: i < 2 ? `p${i}` : null, lastScan: i < 2 ? { id: 'sc', repositoryId: 'r', status: i ? 'FAILED' : 'SUCCEEDED', trigger: 'WEBHOOK', commitSha: 'abc', filesScanned: [], dependencyCount: 412, error: i ? 'pnpm-lock.yaml could not be parsed' : null, startedAt: ago(3), finishedAt: ago(3), createdAt: ago(3) } : null }));
const EVENTS: T.NotificationEvent[] = ['SERVICE_OUTAGE', 'SERVICE_DEGRADED', 'SERVICE_RECOVERED', 'CRITICAL_VULNERABILITY', 'MALICIOUS_PACKAGE', 'PROVIDER_INCIDENT', 'DEPENDENCY_DEPRECATED'];

export const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };

const routes: [RegExp, unknown, unknown][] = [
  [/\/overview$/, overview, { ...overview, projects: 0, dependencies: 0, services: 0, servicesByStatus: noSvc, vulnerabilitiesBySeverity: empty0, openIncidents: 0, activeProviderIncidents: 0, topRisks: [], recentIncidents: [] }],
  [/\/provider-incidents/, [provider], []],
  [/\/projects\/[^/]+\/risk$/, { ...risks[0], history: Array.from({ length: 14 }, (_, i) => ({ score: 30 + Math.round(i * 3.4), computedAt: ago((14 - i) * 24) })) }, { ...risks[4], history: [] }],
  [/\/projects\/[^/]+$/, projects[0], { ...projects[4], counts: { repositories: 0, dependencies: 0, services: 0, openIncidents: 0 } }],
  [/\/projects$/, projects, []],
  [/\/dependencies\/[^/]+$/, { ...deps[0], findings: findings.slice(0, 2), otherProjects: [{ id: 'p1', name: P[1], version: '4.17.20' }, { id: 'p2', name: P[2], version: '4.17.19' }] }, { ...deps[3], findings: [], otherProjects: [] }],
  [/\/dependencies$/, page(deps), page([])],
  [/\/services\/[^/]+\/metrics$/, metrics, { ...metrics, sampleCount: 0, series: [] }],
  [/\/services\/[^/]+\/checks$/, checks, []],
  [/\/services\/[^/]+$/, services[0], services[6]],
  [/\/services$/, services, []],
  [/\/providers$/, [{ slug: 'stripe', name: 'Stripe', homepage: '' }], []],
  [/\/incidents\/[^/]+$/, incidents[0], { ...incidents[4], events: [], affectedProjects: [] }],
  [/\/incidents$/, page(incidents), page([])],
  [/\/(advisories|vulnerabilities)\/[^/]+$/, { advisory: advs[0], impact: { subject: { type: 'ADVISORY', id: 'a1', label: 'Command injection in lodash' }, projects: projects.slice(0, 3).map((p, i) => ({ id: p.id, name: p.name, repositories: ['northwind/checkout'], installedVersions: [i === 2 ? '4.17.19' : '4.17.20'], services: [] })) } }, { advisory: advs[0], impact: { subject: { type: 'ADVISORY', id: 'a1', label: '' }, projects: [] } }],
  [/\/vulnerabilities$/, page(findings), page([])],
  [/\/analytics\/trends$/, Array.from({ length: 30 }, (_, i) => ({ day: ago((29 - i) * 24).slice(0, 10), vulnerabilities: (i * 7) % 5, incidents: i % 6 === 0 ? 1 + (i % 2) : 0, avgRisk: 24 + Math.round(8 * Math.sin(i / 4)) })), []],
  [/\/risk$/, risks, []],
  [/\/members$/, [{ userId: 'u1', email: user.email, name: user.name, role: 'OWNER', joinedAt: ago(9000) }, { userId: 'u2', email: 'tomas@northwind.example', name: 'Tomas Lindqvist', role: 'ADMIN', joinedAt: ago(4000) }], [{ userId: 'u1', email: user.email, name: user.name, role: 'OWNER', joinedAt: ago(1) }]],
  [/\/invitations$/, [{ id: 'iv', email: 'ines@northwind.example', role: 'MEMBER', expiresAt: ago(-120), createdAt: ago(2), acceptedAt: null }], []],
  [/\/audit-logs$/, page([{ id: 'al', actorEmail: user.email, action: 'member.role_changed', targetType: 'member', targetId: 'u2', metadata: { from: 'MEMBER', to: 'ADMIN' }, createdAt: ago(5) }]), page([])],
  [/\/github$/, { configured: true, appSlug: 'di', installations: [{ id: 'g1', accountLogin: 'northwind', accountType: 'Organization', createdAt: ago(400) }] }, { configured: false, appSlug: null, installations: [] }],
  [/\/repositories$/, repos, []],
  [/\/notifications$/, { ...page([{ id: 'n1', event: 'SERVICE_OUTAGE', title: 'Stripe API outage confirmed', body: 'Three consecutive checks failed.', link: null, readAt: null, createdAt: ago(2) }]), unread: 1 }, { ...page([]), unread: 0 }],
  [/\/notification-preferences$/, EVENTS.map((event, i) => ({ event, email: i % 2 === 0, push: true, inApp: true })), EVENTS.map((event) => ({ event, email: false, push: false, inApp: false }))],
];

/** Serves every API call from fixtures. `mode` applies to page data only, never to the session. */
export async function mockApi(pw: Page, initial: Mode = 'data') {
  let mode = initial;
  await pw.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
    const json = (body: unknown, status = 200) => route.fulfill({ status, headers: CORS, contentType: 'application/json', body: JSON.stringify(body) });
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    if (path === '/auth/login') return json({ accessToken: 't', refreshToken: 'r', accessTokenExpiresAt: ago(-1), user });
    if (path === '/auth/refresh') return json({ accessToken: 't', accessTokenExpiresAt: ago(-1), user });
    if (path === '/auth/me') return json(user);
    if (path === '/orgs') return json([org]);
    if (mode === 'loading') return; // never answers
    if (mode === 'error') return json({ type: 'about:blank', title: 'Service unavailable', status: 400, detail: 'The API is not reachable right now.' }, 400);
    const hit = routes.find(([re]) => re.test(path));
    return hit ? json(mode === 'empty' ? hit[2] : hit[1]) : json({ type: 'about:blank', title: `No fixture for ${path}`, status: 404 }, 404);
  });
  return { setMode: (m: Mode) => { mode = m; } };
}
