import type { CheckOutcome } from '@di/shared-types';

export interface Observation {
  checkedAt: Date;
  outcome: CheckOutcome;
  httpStatus: number | null;
  latencyMs: number | null;
}

export interface ExpectedStatus {
  expectedStatusMin: number;
  expectedStatusMax: number;
}

/** An observation counts as "up" only if the request succeeded with an expected status code. */
export function isUp(o: Observation, cfg: ExpectedStatus): boolean {
  return (
    o.outcome === 'SUCCESS' &&
    o.httpStatus !== null &&
    o.httpStatus >= cfg.expectedStatusMin &&
    o.httpStatus <= cfg.expectedStatusMax
  );
}

/** Nearest-rank percentile on a sorted ascending array. */
export function percentile(sorted: number[], p: number): number | null {
  if (!sorted.length) return null;
  const rank = Math.ceil((p / 100) * sorted.length);
  return sorted[Math.min(sorted.length, Math.max(1, rank)) - 1]!;
}

export interface Metrics {
  sampleCount: number;
  uptimePercent: number | null;
  failureRatePercent: number | null;
  avgLatencyMs: number | null;
  p50LatencyMs: number | null;
  p95LatencyMs: number | null;
  p99LatencyMs: number | null;
}

/** Minimum successful samples before a percentile is reported. */
export const MIN_SAMPLES = { p50: 1, p95: 20, p99: 100 } as const;

/**
 * Metrics over a window. BLOCKED observations (our own SSRF policy refusing the request) are
 * excluded — they say nothing about the remote service's availability.
 */
export function computeMetrics(observations: Observation[], cfg: ExpectedStatus): Metrics {
  const relevant = observations.filter((o) => o.outcome !== 'BLOCKED');
  const n = relevant.length;
  if (!n) {
    return { sampleCount: 0, uptimePercent: null, failureRatePercent: null, avgLatencyMs: null, p50LatencyMs: null, p95LatencyMs: null, p99LatencyMs: null };
  }
  const up = relevant.filter((o) => isUp(o, cfg));
  const latencies = relevant
    .filter((o) => o.outcome === 'SUCCESS' && o.latencyMs !== null)
    .map((o) => o.latencyMs!)
    .sort((a, b) => a - b);
  const round = (x: number) => Math.round(x * 100) / 100;
  const avg = latencies.length ? latencies.reduce((a, b) => a + b, 0) / latencies.length : null;
  return {
    sampleCount: n,
    uptimePercent: round((up.length / n) * 100),
    failureRatePercent: round(((n - up.length) / n) * 100),
    avgLatencyMs: avg === null ? null : Math.round(avg),
    p50LatencyMs: latencies.length >= MIN_SAMPLES.p50 ? percentile(latencies, 50) : null,
    p95LatencyMs: latencies.length >= MIN_SAMPLES.p95 ? percentile(latencies, 95) : null,
    p99LatencyMs: latencies.length >= MIN_SAMPLES.p99 ? percentile(latencies, 99) : null,
  };
}
