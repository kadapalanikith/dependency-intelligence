import { describe, expect, it } from 'vitest';
import { decryptSecret, encryptSecret, verifyGitHubSignature } from '../crypto/index.js';
import { createHmac, randomBytes } from 'node:crypto';
import { normalizeStatuspage } from '../providers/statuspage.js';
import { computeRisk, impactPriority, riskLevel } from './score.js';

const empty = { vulnerabilities: [], deprecatedPackages: [], majorVersionsBehind: [], stalePackages: [], services: [], providerIncidents: [] };

describe('computeRisk', () => {
  it('no evidence → score 0, LOW, no factors', () => {
    expect(computeRisk(empty)).toEqual({ score: 0, level: 'LOW', factors: [] });
  });

  it('every point is attributable to a factor with evidence', () => {
    const r = computeRisk({
      ...empty,
      vulnerabilities: [
        { severity: 'CRITICAL', malicious: false, packageName: 'lodash', advisoryId: 'GHSA-1' },
        { severity: 'HIGH', malicious: false, packageName: 'axios', advisoryId: 'GHSA-2' },
      ],
      deprecatedPackages: ['request'],
      services: [{ name: 'Stripe', status: 'DEGRADED' }],
    });
    expect(r.score).toBe(25 + 12 + 3 + 6);
    expect(r.factors.reduce((s, f) => s + f.points, 0)).toBe(r.score);
    expect(r.factors[0]).toMatchObject({ key: 'vulnerabilities', points: 37 });
    expect(r.factors[0]!.evidence).toContain('GHSA-1 (lodash)');
    expect(r.level).toBe('ELEVATED');
  });

  it('caps categories and the total', () => {
    const vulns = Array.from({ length: 10 }, (_, i) => ({ severity: 'CRITICAL' as const, malicious: false, packageName: `p${i}`, advisoryId: `A${i}` }));
    const mal = Array.from({ length: 3 }, (_, i) => ({ severity: 'CRITICAL' as const, malicious: true, packageName: `m${i}`, advisoryId: `MAL-${i}` }));
    const r = computeRisk({ ...empty, vulnerabilities: [...vulns, ...mal] });
    expect(r.factors.find((f) => f.key === 'vulnerabilities')!.points).toBe(50);
    expect(r.factors.find((f) => f.key === 'malicious')!.points).toBe(60);
    expect(r.score).toBe(100);
    expect(r.level).toBe('SEVERE');
  });

  it('levels and priorities', () => {
    expect([0, 10, 25, 50, 75].map(riskLevel)).toEqual(['LOW', 'GUARDED', 'ELEVATED', 'HIGH', 'SEVERE']);
    expect(impactPriority('LOW', 1, true)).toBe('P1');
    expect(impactPriority('CRITICAL', 1, false)).toBe('P1');
    expect(impactPriority('MODERATE', 6, false)).toBe('P2');
    expect(impactPriority('LOW', 10, false)).toBe('P4');
  });
});

describe('crypto', () => {
  const key = randomBytes(32).toString('base64');
  it('AES-GCM round trip with AAD', () => {
    const env = encryptSecret('s3cret', key, 'installation:1');
    expect(env.startsWith('v1.')).toBe(true);
    expect(decryptSecret(env, key, 'installation:1')).toBe('s3cret');
    expect(() => decryptSecret(env, key, 'installation:2')).toThrow();
    expect(() => decryptSecret(env, randomBytes(32).toString('base64'), 'installation:1')).toThrow();
  });

  it('GitHub webhook signature verification', () => {
    const body = Buffer.from('{"action":"created"}');
    const sig = `sha256=${createHmac('sha256', 'whsec-1234567890ab').update(body).digest('hex')}`;
    expect(verifyGitHubSignature(body, sig, 'whsec-1234567890ab')).toBe(true);
    expect(verifyGitHubSignature(body, sig, 'wrong-secret-000000')).toBe(false);
    expect(verifyGitHubSignature(Buffer.from('{"tampered":1}'), sig, 'whsec-1234567890ab')).toBe(false);
    expect(verifyGitHubSignature(body, undefined, 'whsec-1234567890ab')).toBe(false);
    expect(verifyGitHubSignature(body, 'sha1=abc', 'whsec-1234567890ab')).toBe(false);
  });
});

describe('statuspage normalisation', () => {
  it('normalises incidents', () => {
    const r = normalizeStatuspage(
      {
        incidents: [
          {
            id: 'abc',
            name: 'Elevated API errors',
            status: 'investigating',
            impact: 'major',
            created_at: '2026-11-01T10:00:00Z',
            started_at: '2026-11-01T09:55:00Z',
            resolved_at: null,
            shortlink: 'https://stspg.io/x',
            components: [{ name: 'API' }],
            incident_updates: [{ body: 'We are investigating', created_at: '2026-11-01T10:00:00Z', status: 'investigating' }],
          },
        ],
      },
      'incidents',
    );
    expect(r[0]).toMatchObject({ externalId: 'abc', status: 'INVESTIGATING', impact: 'major', components: ['API'], description: 'We are investigating', isMaintenance: false });
    expect(r[0]!.startedAt.toISOString()).toBe('2026-11-01T09:55:00.000Z');
  });

  it('rejects unexpected payloads', () => {
    expect(() => normalizeStatuspage({ foo: 1 }, 'incidents')).toThrow(/Unexpected/);
  });
});
