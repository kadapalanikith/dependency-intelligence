import type { Severity } from '@di/shared-types';

/**
 * CVSS v3.0 / v3.1 base score from a vector string, per the FIRST specification
 * (https://www.first.org/cvss/v3.1/specification-document §7). Returns null for
 * malformed or non-v3 vectors.
 */
export function cvss3BaseScore(vector: string): number | null {
  const m = /^CVSS:3\.[01]\/(.+)$/.exec(vector.trim());
  if (!m) return null;
  const metrics = Object.fromEntries(
    m[1]!.split('/').map((p) => p.split(':') as [string, string]),
  );
  const W = {
    AV: { N: 0.85, A: 0.62, L: 0.55, P: 0.2 },
    AC: { L: 0.77, H: 0.44 },
    UI: { N: 0.85, R: 0.62 },
    CIA: { H: 0.56, L: 0.22, N: 0 },
  } as const;
  const { AV, AC, PR, UI, S, C, I, A } = metrics as Record<string, string>;
  if (!AV || !AC || !PR || !UI || !S || !C || !I || !A) return null;
  const av = W.AV[AV as keyof typeof W.AV];
  const ac = W.AC[AC as keyof typeof W.AC];
  const ui = W.UI[UI as keyof typeof W.UI];
  const c = W.CIA[C as keyof typeof W.CIA];
  const i = W.CIA[I as keyof typeof W.CIA];
  const a = W.CIA[A as keyof typeof W.CIA];
  const changed = S === 'C';
  if (S !== 'U' && S !== 'C') return null;
  const prMap = changed ? { N: 0.85, L: 0.68, H: 0.5 } : { N: 0.85, L: 0.62, H: 0.27 };
  const pr = prMap[PR as keyof typeof prMap];
  if ([av, ac, ui, c, i, a, pr].some((x) => x === undefined)) return null;

  const iss = 1 - (1 - c!) * (1 - i!) * (1 - a!);
  const impact = changed ? 7.52 * (iss - 0.029) - 3.25 * Math.pow(iss - 0.02, 15) : 6.42 * iss;
  const exploitability = 8.22 * av! * ac! * pr! * ui!;
  if (impact <= 0) return 0;
  const raw = changed ? Math.min(1.08 * (impact + exploitability), 10) : Math.min(impact + exploitability, 10);
  return roundUp(raw);
}

/** CVSS v3.1 Roundup (Appendix A) — avoids floating point artefacts. */
function roundUp(x: number): number {
  const int = Math.round(x * 100000);
  if (int % 10000 === 0) return int / 100000;
  return (Math.floor(int / 10000) + 1) / 10;
}

/** CVSS qualitative severity rating scale. */
export function severityFromScore(score: number): Severity {
  if (score >= 9) return 'CRITICAL';
  if (score >= 7) return 'HIGH';
  if (score >= 4) return 'MODERATE';
  if (score > 0) return 'LOW';
  return 'UNRATED';
}

export function normalizeSeverityLabel(label: unknown): Severity | null {
  if (typeof label !== 'string') return null;
  const l = label.trim().toUpperCase();
  if (l === 'CRITICAL') return 'CRITICAL';
  if (l === 'HIGH') return 'HIGH';
  if (l === 'MODERATE' || l === 'MEDIUM') return 'MODERATE';
  if (l === 'LOW') return 'LOW';
  return null;
}
