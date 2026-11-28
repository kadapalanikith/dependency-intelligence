import type { HealthStatus, ProjectRiskDto, RiskFactorDto, Severity } from '@di/shared-types';

export interface RiskInput {
  vulnerabilities: { severity: Severity; malicious: boolean; packageName: string; advisoryId: string }[];
  deprecatedPackages: string[];
  majorVersionsBehind: { packageName: string; installed: string; latest: string }[];
  stalePackages: { packageName: string; lastReleaseAt: Date }[];
  services: { name: string; status: HealthStatus }[];
  providerIncidents: { provider: string; title: string }[];
}

/**
 * Transparent, additive weights. Each category is capped so one noisy category cannot
 * dominate. The total is a prioritisation aid, not a measure of security.
 */
export const RISK_WEIGHTS = {
  severity: { CRITICAL: 25, HIGH: 12, MODERATE: 5, LOW: 1, UNRATED: 2 } as Record<Severity, number>,
  vulnerabilityCap: 50,
  malicious: 40,
  maliciousCap: 60,
  deprecated: 3,
  deprecatedCap: 15,
  majorBehind: 1,
  majorBehindCap: 10,
  stale: 1,
  staleCap: 10,
  staleAfterDays: 730,
  service: { CONFIRMED_OUTAGE: 25, SUSPECTED_OUTAGE: 12, DEGRADED: 6 } as Partial<Record<HealthStatus, number>>,
  serviceCap: 40,
  providerIncident: 8,
  providerIncidentCap: 20,
} as const;

const list = (xs: string[], max = 5) => (xs.length > max ? `${xs.slice(0, max).join(', ')} +${xs.length - max} more` : xs.join(', '));

export function computeRisk(input: RiskInput): { score: number; level: ProjectRiskDto['level']; factors: RiskFactorDto[] } {
  const W = RISK_WEIGHTS;
  const factors: RiskFactorDto[] = [];
  const add = (key: string, label: string, raw: number, cap: number, evidence: string) => {
    if (raw > 0) factors.push({ key, label, points: Math.min(raw, cap), evidence });
  };

  const nonMal = input.vulnerabilities.filter((v) => !v.malicious);
  const bySev = new Map<Severity, string[]>();
  for (const v of nonMal) bySev.set(v.severity, [...(bySev.get(v.severity) ?? []), `${v.advisoryId} (${v.packageName})`]);
  const vulnPts = nonMal.reduce((s, v) => s + W.severity[v.severity], 0);
  add(
    'vulnerabilities',
    'Known vulnerabilities',
    vulnPts,
    W.vulnerabilityCap,
    (['CRITICAL', 'HIGH', 'MODERATE', 'LOW', 'UNRATED'] as Severity[])
      .filter((s) => bySev.has(s))
      .map((s) => `${bySev.get(s)!.length} ${s.toLowerCase()}: ${list(bySev.get(s)!, 3)}`)
      .join('; '),
  );

  const mal = input.vulnerabilities.filter((v) => v.malicious);
  add('malicious', 'Malicious package advisories', mal.length * W.malicious, W.maliciousCap, list(mal.map((m) => `${m.packageName} (${m.advisoryId})`)));

  add('deprecated', 'Deprecated packages', input.deprecatedPackages.length * W.deprecated, W.deprecatedCap, list(input.deprecatedPackages));

  add(
    'outdated',
    'Major versions behind latest',
    input.majorVersionsBehind.length * W.majorBehind,
    W.majorBehindCap,
    list(input.majorVersionsBehind.map((p) => `${p.packageName} ${p.installed} → ${p.latest}`)),
  );

  add(
    'stale',
    `No release in ${Math.round(W.staleAfterDays / 365)}+ years`,
    input.stalePackages.length * W.stale,
    W.staleCap,
    list(input.stalePackages.map((p) => p.packageName)),
  );

  const svcPts = input.services.reduce((s, x) => s + (W.service[x.status] ?? 0), 0);
  add(
    'availability',
    'Service availability',
    svcPts,
    W.serviceCap,
    list(input.services.filter((s) => W.service[s.status]).map((s) => `${s.name}: ${s.status.toLowerCase().replace(/_/g, ' ')}`)),
  );

  add(
    'provider',
    'Provider-reported incidents',
    input.providerIncidents.length * W.providerIncident,
    W.providerIncidentCap,
    list(input.providerIncidents.map((p) => `${p.provider}: ${p.title}`), 3),
  );

  const score = Math.min(100, factors.reduce((s, f) => s + f.points, 0));
  return { score, level: riskLevel(score), factors: factors.sort((a, b) => b.points - a.points) };
}

export function riskLevel(score: number): ProjectRiskDto['level'] {
  if (score >= 75) return 'SEVERE';
  if (score >= 50) return 'HIGH';
  if (score >= 25) return 'ELEVATED';
  if (score >= 10) return 'GUARDED';
  return 'LOW';
}

/** Priority for an impacted item: severity rank weighted by breadth of impact. */
export function impactPriority(severity: Severity, affectedProjects: number, malicious: boolean): 'P1' | 'P2' | 'P3' | 'P4' {
  if (malicious || (severity === 'CRITICAL' && affectedProjects >= 1)) return 'P1';
  if (severity === 'HIGH' || (severity === 'MODERATE' && affectedProjects >= 5)) return 'P2';
  if (severity === 'MODERATE') return 'P3';
  return 'P4';
}
