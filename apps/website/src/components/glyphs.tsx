import type { HealthStatus, Severity } from '@di/shared-types';
import { cn } from './styles';

/**
 * Status and severity are never colour-only: each state has its own silhouette, so they survive
 * colour-vision deficiency, greyscale print and forced-colors mode.
 */
const STATUS_SHAPE: Record<HealthStatus, React.ReactNode> = {
  HEALTHY: <circle cx="6" cy="6" r="4.5" />,
  DEGRADED: <path d="M6 .8 11.2 6 6 11.2.8 6Z" />,
  SUSPECTED_OUTAGE: <path d="M6 1 11.4 10.6H.6Z" />,
  CONFIRMED_OUTAGE: <path d="M1.4 1.4h9.2v9.2H1.4Z" />,
  UNKNOWN: <circle cx="6" cy="6" r="3.8" fill="none" stroke="currentColor" strokeWidth="1.6" />,
  MAINTENANCE: <path d="M1 4.2h10v3.6H1Z" />,
};
export function StatusGlyph({ status, className }: { status: HealthStatus; className?: string }) {
  return (
    <svg viewBox="0 0 12 12" width="10" height="10" fill="currentColor" aria-hidden className={cn('shrink-0', className)}>
      {STATUS_SHAPE[status]}
    </svg>
  );
}

const SEV_LEVEL: Record<Severity, number> = { CRITICAL: 4, HIGH: 3, MODERATE: 2, LOW: 1, UNRATED: 0 };
/** Four-step load gauge: filled steps = severity reported by the advisory source. */
export function SeverityGlyph({ severity, className }: { severity: Severity; className?: string }) {
  return (
    <svg viewBox="0 0 14 12" width="14" height="12" fill="currentColor" aria-hidden className={cn('shrink-0', className)}>
      {[0, 1, 2, 3].map((i) => (
        <rect key={i} x={i * 3.6} y={9 - i * 2.6} width="2.6" height={3 + i * 2.6} opacity={i < SEV_LEVEL[severity] ? 1 : 0.25} />
      ))}
    </svg>
  );
}
