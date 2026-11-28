import type { ProjectRiskDto, RiskFactorDto } from '@di/shared-types';
import { cn } from './styles';

const LEVEL: Record<ProjectRiskDto['level'], string> = {
  LOW: 'bg-ok',
  GUARDED: 'bg-accent',
  ELEVATED: 'bg-warn',
  HIGH: 'bg-suspect',
  SEVERE: 'bg-down',
};

export function RiskBar({ score, level }: { score: number; level: ProjectRiskDto['level'] }) {
  return (
    <div className="flex items-center gap-2" title={`Risk ${score}/100 (${level.toLowerCase()})`}>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-sunken">
        <div className={cn('h-full rounded-full', LEVEL[level])} style={{ width: `${Math.max(score, 2)}%` }} />
      </div>
      <span className="tabular w-8 text-right text-[13px] font-semibold">{score}</span>
      <span className="w-16 text-[11px] uppercase tracking-wide text-subtle">{level.toLowerCase()}</span>
    </div>
  );
}

/** Lists the evidence behind a score. Always shown next to a score so it is never a black box. */
export function RiskFactors({ factors }: { factors: RiskFactorDto[] }) {
  if (!factors.length) return <p className="text-[13px] text-muted">No risk evidence recorded for this project.</p>;
  return (
    <ul className="divide-y divide-line">
      {factors.map((f) => (
        <li key={f.key} className="grid grid-cols-[1fr_auto] gap-3 py-2">
          <div className="min-w-0">
            <p className="text-[13px] font-medium">{f.label}</p>
            <p className="text-xs text-muted">{f.evidence}</p>
          </div>
          <span className="tabular text-[13px] font-semibold">+{f.points}</span>
        </li>
      ))}
    </ul>
  );
}

export const RISK_DISCLAIMER = 'Risk scores are additive, capped indicators derived from stored evidence. They help prioritise work and are not a security guarantee.';
