import type { OverviewDto } from './index.js';

/** Presentation logic shared by the website and the mobile app, so both tell the same story. */

/** `CONFIRMED_OUTAGE` becomes `Confirmed outage`; acronyms are kept. */
export const titleCase = (v: string) => (v === 'API' || v === 'AI' ? v : v.charAt(0) + v.slice(1).toLowerCase().replace(/_/g, ' '));

export function duration(fromIso: string, toIso?: string | null): string {
  const m = Math.max(0, Math.round(((toIso ? Date.parse(toIso) : Date.now()) - Date.parse(fromIso)) / 60000));
  if (m < 60) return `${m}m`;
  if (m < 1440) return `${Math.floor(m / 60)}h ${m % 60}m`;
  return `${Math.floor(m / 1440)}d ${Math.floor((m % 1440) / 60)}h`;
}

const PARTS = ['major', 'minor', 'patch'] as const;
const parse = (v: string | null) => {
  const m = v?.match(/^v?(\d+)(?:\.(\d+))?(?:\.(\d+))?$/);
  return m ? [Number(m[1]), Number(m[2] ?? 0), Number(m[3] ?? 0)] : null;
};

/** How far behind an installed version is. Null when either side is not a plain release version. */
export function versionGap(installed: string | null, latest: string | null): { part: (typeof PARTS)[number]; by: number } | 'current' | null {
  const a = parse(installed);
  const b = parse(latest);
  if (!a || !b) return null;
  for (let i = 0; i < 3; i++) {
    if (a[i]! > b[i]!) return 'current';
    if (a[i]! < b[i]!) return { part: PARTS[i]!, by: b[i]! - a[i]! };
  }
  return 'current';
}

/** Band edges from the risk engine (riskLevel in @di/engine). */
export const RISK_BANDS = [0, 10, 25, 50, 75, 100] as const;

export const RISK_DISCLAIMER =
  'Risk scores are additive, capped indicators derived from stored evidence. They help prioritise work and are not a security guarantee.';

/** The one sentence Overview leads with. States only what stored evidence supports. */
export function overviewFinding(o: OverviewDto): string {
  if (!o.projects) return 'Nothing is being watched yet.';
  const top = [...o.topRisks].sort((a, b) => b.score - a.score)[0];
  const worst = top?.factors.length ? [...top.factors].sort((a, b) => b.points - a.points)[0]! : null;
  if (!top || !worst) return `No risk evidence is recorded against any of your ${o.projects} project${o.projects === 1 ? '' : 's'}.`;
  return `${top.projectName} carries the most risk at ${top.score} of 100, driven by ${worst.label.toLowerCase()}.`;
}
