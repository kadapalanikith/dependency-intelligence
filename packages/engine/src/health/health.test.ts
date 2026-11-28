import { describe, expect, it } from 'vitest';
import type { CheckOutcome } from '@di/shared-types';
import { classifyHealth } from './classifier.js';
import { computeMetrics, percentile, type Observation } from './stats.js';

const cfg = { expectedStatusMin: 200, expectedStatusMax: 399, degradedLatencyMs: 1000 };
const t0 = Date.UTC(2026, 0, 1);
const ok = (latency = 100, i = 0): Observation => ({ checkedAt: new Date(t0 - i * 60_000), outcome: 'SUCCESS', httpStatus: 200, latencyMs: latency });
const fail = (outcome: CheckOutcome = 'TIMEOUT', i = 0): Observation => ({ checkedAt: new Date(t0 - i * 60_000), outcome, httpStatus: null, latencyMs: null });
const http500 = (): Observation => ({ checkedAt: new Date(t0), outcome: 'SUCCESS', httpStatus: 503, latencyMs: 50 });

describe('classifyHealth', () => {
  it('UNKNOWN without observations', () => {
    expect(classifyHealth([], cfg).status).toBe('UNKNOWN');
  });

  it('a single failure is never an outage', () => {
    const c = classifyHealth([fail(), ok(), ok()], cfg);
    expect(c.status).toBe('DEGRADED');
    expect(c.status).not.toMatch(/OUTAGE/);
  });

  it('two consecutive failures → SUSPECTED_OUTAGE', () => {
    expect(classifyHealth([fail(), fail(), ok()], cfg).status).toBe('SUSPECTED_OUTAGE');
  });

  it('three consecutive failures → CONFIRMED_OUTAGE', () => {
    const c = classifyHealth([fail('CONNECTION_FAILURE'), fail('DNS_FAILURE'), http500(), ok()], cfg);
    expect(c.status).toBe('CONFIRMED_OUTAGE');
    expect(c.evidence.consecutiveFailures).toBe(3);
  });

  it('unexpected HTTP status counts as a failure', () => {
    expect(classifyHealth([http500(), http500(), http500()], cfg).status).toBe('CONFIRMED_OUTAGE');
  });

  it('provider incident corroborates earlier', () => {
    const p = { activeIncident: true, maintenanceInProgress: false, label: 'Stripe: API errors' };
    expect(classifyHealth([fail(), fail()], cfg, p).status).toBe('CONFIRMED_OUTAGE');
    expect(classifyHealth([fail(), ok()], cfg, p).status).toBe('SUSPECTED_OUTAGE');
  });

  it('provider incident alone does not mark our observations as failing', () => {
    const c = classifyHealth([ok(), ok(), ok()], cfg, { activeIncident: true, maintenanceInProgress: false });
    expect(c.status).toBe('HEALTHY');
    expect(c.reason).toMatch(/provider reports/);
  });

  it('failures during provider maintenance → MAINTENANCE', () => {
    expect(classifyHealth([fail(), fail(), fail()], cfg, { activeIncident: false, maintenanceInProgress: true }).status).toBe('MAINTENANCE');
  });

  it('flapping → DEGRADED', () => {
    const obs = [ok(), fail(), ok(), fail(), ok(), fail(), ok(), ok(), ok(), ok()];
    expect(classifyHealth(obs, cfg).status).toBe('DEGRADED');
  });

  it('latency degradation uses the median of the last three successes', () => {
    expect(classifyHealth([ok(1500), ok(1600), ok(1200)], cfg).status).toBe('DEGRADED');
    expect(classifyHealth([ok(5000), ok(100), ok(100)], cfg).status).toBe('HEALTHY');
  });

  it('blocked-by-policy → UNKNOWN, not an outage', () => {
    expect(classifyHealth([fail('BLOCKED'), fail('BLOCKED'), fail('BLOCKED')], cfg).status).toBe('UNKNOWN');
  });

  it('recovery after outage: DEGRADED while recovering, HEALTHY after 3 consecutive passes', () => {
    expect(classifyHealth([ok(), fail(), fail(), fail()], cfg).status).toBe('HEALTHY');
    expect(classifyHealth([ok(), fail(), fail(), fail(), fail(), ok()], cfg).status).toBe('DEGRADED');
    expect(classifyHealth([ok(), ok(), fail(), fail(), fail(), fail(), ok()], cfg).status).toBe('DEGRADED');
    expect(classifyHealth([ok(), ok(), ok(), fail(), fail(), fail(), fail(), ok()], cfg).status).toBe('HEALTHY');
  });
});

describe('metrics', () => {
  it('nearest-rank percentiles', () => {
    const s = Array.from({ length: 100 }, (_, i) => i + 1);
    expect(percentile(s, 50)).toBe(50);
    expect(percentile(s, 95)).toBe(95);
    expect(percentile(s, 99)).toBe(99);
    expect(percentile([], 50)).toBeNull();
  });

  it('uptime, failure rate, and sample-size gating for p95/p99', () => {
    const obs = [...Array.from({ length: 9 }, (_, i) => ok(100 + i * 10)), fail()];
    const m = computeMetrics(obs, cfg);
    expect(m.sampleCount).toBe(10);
    expect(m.uptimePercent).toBe(90);
    expect(m.failureRatePercent).toBe(10);
    expect(m.p50LatencyMs).toBe(140);
    expect(m.p95LatencyMs).toBeNull(); // < 20 samples
    expect(m.p99LatencyMs).toBeNull(); // < 100 samples
  });

  it('reports p99 with ≥100 successful samples and excludes BLOCKED', () => {
    const obs = [...Array.from({ length: 100 }, (_, i) => ok(i + 1)), fail('BLOCKED')];
    const m = computeMetrics(obs, cfg);
    expect(m.sampleCount).toBe(100);
    expect(m.p99LatencyMs).toBe(99);
    expect(m.avgLatencyMs).toBe(51);
  });

  it('empty window', () => {
    expect(computeMetrics([], cfg).uptimePercent).toBeNull();
  });
});
