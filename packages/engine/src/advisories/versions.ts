import semver from 'semver';
import { compare as pep440Compare, valid as pep440Valid } from '@renovatebot/pep440';
import type { Ecosystem } from '@di/shared-types';

export type VersionComparator = (a: string, b: string) => number;

const npmCompare: VersionComparator = (a, b) => {
  const va = semver.valid(a, { loose: true });
  const vb = semver.valid(b, { loose: true });
  if (!va || !vb) return a.localeCompare(b);
  return semver.compare(va, vb, { loose: true });
};

export const comparators: Record<Ecosystem, VersionComparator> = {
  npm: npmCompare,
  PyPI: (a, b) => pep440Compare(a, b),
};

export function isValidVersion(ecosystem: Ecosystem, v: string): boolean {
  return ecosystem === 'npm' ? !!semver.valid(v, { loose: true }) : !!pep440Valid(v);
}

export interface OsvRangeEvent {
  introduced?: string;
  fixed?: string;
  last_affected?: string;
  limit?: string;
}
export interface OsvRange {
  type: 'SEMVER' | 'ECOSYSTEM' | 'GIT';
  events: OsvRangeEvent[];
}
export interface OsvAffected {
  package?: { ecosystem: string; name: string; purl?: string };
  ranges?: OsvRange[];
  versions?: string[];
  database_specific?: Record<string, unknown>;
  ecosystem_specific?: Record<string, unknown>;
}

/**
 * OSV range evaluation, following the algorithm in the OSV schema specification:
 * walk events in version order; `introduced` opens, `fixed` closes (exclusive),
 * `last_affected` closes (inclusive). "0" is lower than every version.
 */
export function isVersionInRange(ecosystem: Ecosystem, version: string, range: OsvRange): boolean {
  if (range.type === 'GIT') return false;
  if (!isValidVersion(ecosystem, version)) return false;
  const cmp = comparators[ecosystem];
  const key = (e: OsvRangeEvent) => e.introduced ?? e.fixed ?? e.last_affected ?? e.limit ?? '0';
  const sorted = [...range.events].sort((a, b) => {
    const ka = key(a);
    const kb = key(b);
    if (ka === '0') return -1;
    if (kb === '0') return 1;
    if (!isValidVersion(ecosystem, ka) || !isValidVersion(ecosystem, kb)) return 0;
    return cmp(ka, kb);
  });
  let affected = false;
  for (const e of sorted) {
    if (e.introduced !== undefined) {
      if (e.introduced === '0' || (isValidVersion(ecosystem, e.introduced) && cmp(version, e.introduced) >= 0)) affected = true;
    } else if (e.fixed !== undefined) {
      if (isValidVersion(ecosystem, e.fixed) && cmp(version, e.fixed) >= 0) affected = false;
    } else if (e.last_affected !== undefined) {
      if (isValidVersion(ecosystem, e.last_affected) && cmp(version, e.last_affected) > 0) affected = false;
    } else if (e.limit !== undefined) {
      if (isValidVersion(ecosystem, e.limit) && cmp(version, e.limit) >= 0) return false;
    }
  }
  return affected;
}

export function isAffected(ecosystem: Ecosystem, version: string, affected: OsvAffected): boolean {
  if (affected.versions?.includes(version)) return true;
  return (affected.ranges ?? []).some((r) => isVersionInRange(ecosystem, version, r));
}

/** Human-readable ranges, e.g. ">=1.0.0 <1.2.3". */
export function describeRanges(affected: OsvAffected): string[] {
  const out: string[] = [];
  for (const r of affected.ranges ?? []) {
    if (r.type === 'GIT') continue;
    let open: string | null = null;
    for (const e of r.events) {
      if (e.introduced !== undefined) open = e.introduced;
      else if (e.fixed !== undefined) {
        out.push(open && open !== '0' ? `>=${open} <${e.fixed}` : `<${e.fixed}`);
        open = null;
      } else if (e.last_affected !== undefined) {
        out.push(open && open !== '0' ? `>=${open} <=${e.last_affected}` : `<=${e.last_affected}`);
        open = null;
      }
    }
    if (open !== null) out.push(open === '0' ? 'all versions' : `>=${open}`);
  }
  if (!out.length && affected.versions?.length) out.push(...affected.versions.slice(0, 20));
  return out;
}

export function fixedVersions(affected: OsvAffected): string[] {
  const s = new Set<string>();
  for (const r of affected.ranges ?? []) for (const e of r.events) if (e.fixed) s.add(e.fixed);
  return [...s];
}

/** OSV ecosystem names for our ecosystems. */
export const OSV_ECOSYSTEM: Record<Ecosystem, string> = { npm: 'npm', PyPI: 'PyPI' };

/** GHSA `vulnerable_version_range`, e.g. ">= 1.0.0, < 1.2.3" or "<= 2.0". */
export function matchesGhsaRange(ecosystem: Ecosystem, version: string, range: string): boolean {
  if (!isValidVersion(ecosystem, version)) return false;
  const parts = range.split(',').map((p) => p.trim().replace(/\s+/g, '')).filter(Boolean);
  if (!parts.length) return false;
  const cmp = comparators[ecosystem];
  return parts.every((p) => {
    const m = /^(>=|<=|>|<|=|==)?(.+)$/.exec(p);
    if (!m) return false;
    const op = m[1] ?? '=';
    const target = m[2]!;
    if (!isValidVersion(ecosystem, target)) return false;
    const c = cmp(version, target);
    switch (op) {
      case '>=': return c >= 0;
      case '<=': return c <= 0;
      case '>': return c > 0;
      case '<': return c < 0;
      default: return c === 0;
    }
  });
}

/** Stored affected-package record (see Prisma AdvisoryAffected). */
export interface AffectedRecord {
  ranges: OsvRange[];
  versions: string[];
  rangesText: string[];
}

export function recordAffectsVersion(ecosystem: Ecosystem, version: string, rec: AffectedRecord): boolean {
  if (rec.ranges.length || rec.versions.length) {
    return isAffected(ecosystem, version, { ranges: rec.ranges, versions: rec.versions });
  }
  return rec.rangesText.some((r) => matchesGhsaRange(ecosystem, version, r));
}
