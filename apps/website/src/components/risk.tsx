import type { ProjectRiskDto, RiskFactorDto } from '@di/shared-types';
import { RISK_BANDS } from '@di/shared-types';
import { cn } from './styles';

const LEVEL: Record<ProjectRiskDto['level'], { fill: string; step: number }> = {
  LOW: { fill: 'bg-ok', step: 1 },
  GUARDED: { fill: 'bg-accent', step: 2 },
  ELEVATED: { fill: 'bg-warn', step: 3 },
  HIGH: { fill: 'bg-suspect', step: 4 },
  SEVERE: { fill: 'bg-down', step: 5 },
};

/** Score gauge divided at the engine's own level thresholds, so position explains the level. */
export function RiskBar({ score, level }: { score: number; level: ProjectRiskDto['level'] }) {
  const l = LEVEL[level];
  return (
    <div className="flex items-center gap-3">
      <span className="display min-w-8 text-lg">{score}</span>
      <div className="min-w-0 flex-1">
        <div className="flex h-1.5 gap-0.5" role="img" aria-label={`Risk ${score} of 100, ${level.toLowerCase()}`}>
          {RISK_BANDS.slice(1).map((end, i) => {
            const start = RISK_BANDS[i]!;
            const filled = Math.min(1, Math.max(0, (score - start) / (end - start)));
            return (
              <span key={end} className="relative overflow-hidden bg-line first:rounded-l-full last:rounded-r-full" style={{ flexGrow: end - start, flexBasis: 0 }}>
                <span className={cn('absolute inset-y-0 left-0', l.fill)} style={{ width: `${filled * 100}%` }} />
              </span>
            );
          })}
        </div>
        <span className="mt-1 block text-xs text-muted">{level.charAt(0) + level.slice(1).toLowerCase()}</span>
      </div>
    </div>
  );
}

/** Lists the evidence behind a score. Always shown next to a score so it is never a black box. */
export function RiskFactors({ factors }: { factors: RiskFactorDto[] }) {
  if (!factors.length) return <p className="text-[13px] text-muted">No risk evidence recorded for this project.</p>;
  const max = Math.max(...factors.map((f) => f.points));
  return (
    <ul className="divide-y divide-line">
      {factors.map((f) => (
        <li key={f.key} className="py-2.5">
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-[13px] font-semibold">{f.label}</p>
            <span className="tabular text-[13px] font-semibold">+{f.points}</span>
          </div>
          <div className="my-1.5 h-1 rounded-r-full bg-accent" style={{ width: `${(f.points / max) * 100}%` }} aria-hidden />
          <p className="text-xs text-muted [overflow-wrap:anywhere]">{f.evidence}</p>
        </li>
      ))}
    </ul>
  );
}

export { RISK_DISCLAIMER } from '@di/shared-types';
