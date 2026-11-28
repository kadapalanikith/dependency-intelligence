import type { HealthStatus } from '@di/shared-types';
import { isUp, type ExpectedStatus, type Observation } from './stats.js';

export interface ClassifierConfig extends ExpectedStatus {
  degradedLatencyMs: number;
}

export interface ProviderSignal {
  /** Provider-reported incident currently active on a component this service maps to. */
  activeIncident: boolean;
  /** Provider-reported maintenance currently in progress. */
  maintenanceInProgress: boolean;
  label?: string;
}

export interface Classification {
  status: HealthStatus;
  reason: string;
  evidence: {
    consecutiveFailures: number;
    recentFailures: number;
    recentSamples: number;
    medianRecentLatencyMs: number | null;
    providerIncident: boolean;
    maintenance: boolean;
  };
}

/** Thresholds are deliberately conservative: one failed check never produces an outage. */
export const CLASSIFIER_RULES = {
  confirmAfterFailures: 3,
  confirmAfterFailuresWithProvider: 2,
  suspectAfterFailures: 2,
  window: 10,
  flappingFailureRatio: 0.3,
  latencySamples: 3,
  recoveryChecks: 3,
} as const;

/**
 * Classify service health from recent observations (newest first) plus provider signals.
 *
 *   0 observations                          → UNKNOWN
 *   latest blocked by policy                → UNKNOWN
 *   failing + provider maintenance          → MAINTENANCE
 *   ≥3 consecutive failures                 → CONFIRMED_OUTAGE
 *   ≥2 consecutive + provider incident      → CONFIRMED_OUTAGE (corroborated)
 *   2 consecutive failures                  → SUSPECTED_OUTAGE
 *   1 failure + provider incident           → SUSPECTED_OUTAGE
 *   1 failure                               → DEGRADED (awaiting confirmation)
 *   ≥30% failures in window and a failure in the last 3 (flapping/recovering) → DEGRADED
 *   median latency of last 3 > threshold    → DEGRADED
 *   otherwise                               → HEALTHY
 */
export function classifyHealth(
  newestFirst: Observation[],
  cfg: ClassifierConfig,
  provider: ProviderSignal = { activeIncident: false, maintenanceInProgress: false },
): Classification {
  const R = CLASSIFIER_RULES;
  const window = newestFirst.slice(0, R.window);
  let consecutive = 0;
  for (const o of window) {
    if (o.outcome === 'BLOCKED') break;
    if (isUp(o, cfg)) break;
    consecutive++;
  }
  const considered = window.filter((o) => o.outcome !== 'BLOCKED');
  const recentFailures = considered.filter((o) => !isUp(o, cfg)).length;
  const lat = window
    .filter((o) => isUp(o, cfg) && o.latencyMs !== null)
    .slice(0, R.latencySamples)
    .map((o) => o.latencyMs!)
    .sort((a, b) => a - b);
  const median = lat.length === R.latencySamples ? lat[Math.floor(lat.length / 2)]! : null;
  const evidence = {
    consecutiveFailures: consecutive,
    recentFailures,
    recentSamples: considered.length,
    medianRecentLatencyMs: median,
    providerIncident: provider.activeIncident,
    maintenance: provider.maintenanceInProgress,
  };
  const out = (status: HealthStatus, reason: string): Classification => ({ status, reason, evidence });
  const providerNote = provider.label ? ` (${provider.label})` : '';

  if (!window.length) return out('UNKNOWN', 'No observations yet');
  if (window[0]!.outcome === 'BLOCKED') return out('UNKNOWN', 'Endpoint blocked by network safety policy');

  if (consecutive > 0 && provider.maintenanceInProgress) {
    return out('MAINTENANCE', `Failing during provider-reported maintenance${providerNote}`);
  }
  if (consecutive >= R.confirmAfterFailures) {
    return out('CONFIRMED_OUTAGE', `${consecutive} consecutive failed checks`);
  }
  if (consecutive >= R.confirmAfterFailuresWithProvider && provider.activeIncident) {
    return out('CONFIRMED_OUTAGE', `${consecutive} consecutive failed checks, corroborated by provider incident${providerNote}`);
  }
  if (consecutive >= R.suspectAfterFailures) {
    return out('SUSPECTED_OUTAGE', `${consecutive} consecutive failed checks; awaiting confirmation`);
  }
  if (consecutive === 1 && provider.activeIncident) {
    return out('SUSPECTED_OUTAGE', `Latest check failed and provider reports an incident${providerNote}`);
  }
  if (consecutive === 1) {
    return out('DEGRADED', 'Latest check failed; awaiting confirmation');
  }
  // Intermittent failures only count while one occurred recently, so after an outage the
  // service returns to HEALTHY after `recoveryChecks` consecutive passes.
  const recentFailure = considered.slice(0, R.recoveryChecks).some((o) => !isUp(o, cfg));
  if (recentFailure && considered.length >= 5 && recentFailures / considered.length >= R.flappingFailureRatio) {
    return out('DEGRADED', `${recentFailures} of last ${considered.length} checks failed (intermittent or recovering)`);
  }
  if (median !== null && median > cfg.degradedLatencyMs) {
    return out('DEGRADED', `Median latency ${median} ms exceeds ${cfg.degradedLatencyMs} ms threshold`);
  }
  if (provider.activeIncident) {
    return out('HEALTHY', `Checks passing; provider reports an incident${providerNote}`);
  }
  return out('HEALTHY', 'Checks passing');
}

/** Whether a status transition should open (or escalate) an incident. */
export function incidentKindFor(status: HealthStatus): 'OUTAGE' | 'DEGRADATION' | null {
  if (status === 'CONFIRMED_OUTAGE') return 'OUTAGE';
  if (status === 'DEGRADED' || status === 'SUSPECTED_OUTAGE') return 'DEGRADATION';
  return null;
}
