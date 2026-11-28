import type { Ecosystem, Severity } from '@di/shared-types';
import { cvss3BaseScore, normalizeSeverityLabel, severityFromScore } from './cvss.js';
import { describeRanges, fixedVersions, type OsvAffected } from './versions.js';
import { normalizePyPIName } from '../parsers/types.js';

/** Subset of the OSV schema (https://ossf.github.io/osv-schema/). */
export interface OsvVulnerability {
  id: string;
  modified: string;
  published?: string;
  withdrawn?: string;
  aliases?: string[];
  related?: string[];
  summary?: string;
  details?: string;
  severity?: { type: string; score: string }[];
  affected?: OsvAffected[];
  references?: { type: string; url: string }[];
  database_specific?: Record<string, unknown>;
}

export interface NormalizedAdvisory {
  source: 'OSV' | 'GHSA';
  sourceId: string;
  /** Canonical dedup key: GHSA id if present, else CVE, else source id. */
  canonicalId: string;
  aliases: string[];
  summary: string | null;
  details: string | null;
  severity: Severity;
  /** Where the severity came from — never invented. */
  severitySource: 'DATABASE' | 'CVSS_V3' | 'CVSS_V4_LABEL' | 'NONE';
  cvssScore: number | null;
  cvssVector: string | null;
  malicious: boolean;
  publishedAt: Date | null;
  modifiedAt: Date | null;
  withdrawnAt: Date | null;
  references: { type: string; url: string }[];
  affected: {
    ecosystem: Ecosystem;
    packageName: string;
    ranges: OsvAffected['ranges'];
    versions: string[];
    rangesText: string[];
    patched: string[];
  }[];
}

const ECO_MAP: Record<string, Ecosystem> = { npm: 'npm', PyPI: 'PyPI' };

export function canonicalAdvisoryId(id: string, aliases: string[]): string {
  const all = [id, ...aliases];
  return all.find((a) => a.startsWith('GHSA-')) ?? all.find((a) => a.startsWith('CVE-')) ?? id;
}

export function normalizeOsv(v: OsvVulnerability): NormalizedAdvisory {
  const aliases = [...new Set(v.aliases ?? [])].filter((a) => a !== v.id);
  let severity: Severity = 'UNRATED';
  let severitySource: NormalizedAdvisory['severitySource'] = 'NONE';
  let cvssScore: number | null = null;
  let cvssVector: string | null = null;

  const v3 = v.severity?.find((s) => s.type === 'CVSS_V3');
  const v4 = v.severity?.find((s) => s.type === 'CVSS_V4');
  if (v3) {
    cvssVector = v3.score;
    cvssScore = cvss3BaseScore(v3.score);
  } else if (v4) {
    cvssVector = v4.score;
  }
  const dbLabel = normalizeSeverityLabel(v.database_specific?.severity);
  if (dbLabel) {
    severity = dbLabel;
    severitySource = 'DATABASE';
  } else if (cvssScore !== null) {
    severity = severityFromScore(cvssScore);
    severitySource = 'CVSS_V3';
  }

  const malicious = v.id.startsWith('MAL-') || aliases.some((a) => a.startsWith('MAL-'));
  const affected: NormalizedAdvisory['affected'] = [];
  for (const a of v.affected ?? []) {
    const eco = a.package ? ECO_MAP[a.package.ecosystem] : undefined;
    if (!eco || !a.package) continue;
    affected.push({
      ecosystem: eco,
      packageName: eco === 'PyPI' ? normalizePyPIName(a.package.name) : a.package.name,
      ranges: a.ranges ?? [],
      versions: a.versions ?? [],
      rangesText: describeRanges(a),
      patched: fixedVersions(a),
    });
  }
  const date = (s?: string) => (s ? new Date(s) : null);
  return {
    source: v.id.startsWith('GHSA-') ? 'GHSA' : 'OSV',
    sourceId: v.id,
    canonicalId: canonicalAdvisoryId(v.id, aliases),
    aliases,
    summary: v.summary?.slice(0, 1000) ?? null,
    details: v.details?.slice(0, 20000) ?? null,
    severity,
    severitySource,
    cvssScore,
    cvssVector,
    malicious,
    publishedAt: date(v.published),
    modifiedAt: date(v.modified),
    withdrawnAt: date(v.withdrawn),
    references: (v.references ?? []).slice(0, 50),
    affected,
  };
}

/** GitHub REST global advisory (GET /advisories) → OSV-like shape for shared normalisation. */
export interface GhsaGlobalAdvisory {
  ghsa_id: string;
  cve_id: string | null;
  summary: string;
  description: string | null;
  severity: string;
  type: 'reviewed' | 'unreviewed' | 'malware';
  identifiers?: { type: string; value: string }[];
  references?: string[];
  published_at: string | null;
  updated_at: string;
  withdrawn_at: string | null;
  cvss?: { vector_string: string | null; score: number | null } | null;
  cvss_severities?: { cvss_v3?: { vector_string: string | null; score: number | null } | null } | null;
  vulnerabilities?: {
    package: { ecosystem: string; name: string } | null;
    vulnerable_version_range: string | null;
    first_patched_version: string | null;
    vulnerable_functions?: string[];
  }[];
}

const GHSA_ECO: Record<string, Ecosystem> = { npm: 'npm', pip: 'PyPI' };

export function normalizeGhsa(a: GhsaGlobalAdvisory): NormalizedAdvisory {
  const aliases = [a.cve_id, ...(a.identifiers ?? []).map((i) => i.value)].filter(
    (x): x is string => !!x && x !== a.ghsa_id,
  );
  const vector = a.cvss_severities?.cvss_v3?.vector_string ?? a.cvss?.vector_string ?? null;
  const score = a.cvss_severities?.cvss_v3?.score ?? a.cvss?.score ?? (vector ? cvss3BaseScore(vector) : null);
  const label = normalizeSeverityLabel(a.severity);
  const affected: NormalizedAdvisory['affected'] = [];
  for (const v of a.vulnerabilities ?? []) {
    const eco = v.package ? GHSA_ECO[v.package.ecosystem] : undefined;
    if (!eco || !v.package) continue;
    affected.push({
      ecosystem: eco,
      packageName: eco === 'PyPI' ? normalizePyPIName(v.package.name) : v.package.name,
      ranges: [],
      versions: [],
      rangesText: v.vulnerable_version_range ? [v.vulnerable_version_range] : [],
      patched: v.first_patched_version ? [v.first_patched_version] : [],
    });
  }
  return {
    source: 'GHSA',
    sourceId: a.ghsa_id,
    canonicalId: a.ghsa_id,
    aliases: [...new Set(aliases)],
    summary: a.summary?.slice(0, 1000) ?? null,
    details: a.description?.slice(0, 20000) ?? null,
    severity: label ?? (score ? severityFromScore(score) : 'UNRATED'),
    severitySource: label ? 'DATABASE' : score ? 'CVSS_V3' : 'NONE',
    cvssScore: score ?? null,
    cvssVector: vector,
    malicious: a.type === 'malware',
    publishedAt: a.published_at ? new Date(a.published_at) : null,
    modifiedAt: new Date(a.updated_at),
    withdrawnAt: a.withdrawn_at ? new Date(a.withdrawn_at) : null,
    references: (a.references ?? []).slice(0, 50).map((url) => ({ type: 'WEB', url })),
    affected,
  };
}
