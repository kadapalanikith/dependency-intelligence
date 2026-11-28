import { describe, expect, it } from 'vitest';
import { cvss3BaseScore, severityFromScore } from './cvss.js';
import { normalizeGhsa, normalizeOsv } from './osv.js';
import { describeRanges, isAffected, matchesGhsaRange, recordAffectsVersion } from './versions.js';

describe('CVSS v3 base score (FIRST reference values)', () => {
  it.each([
    ['CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H', 9.8],
    ['CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:C/C:H/I:H/A:H', 10.0],
    ['CVSS:3.1/AV:N/AC:L/PR:N/UI:R/S:C/C:L/I:L/A:N', 6.1],
    ['CVSS:3.0/AV:N/AC:H/PR:N/UI:N/S:U/C:H/I:N/A:N', 5.9],
    ['CVSS:3.1/AV:L/AC:L/PR:L/UI:N/S:U/C:H/I:H/A:H', 7.8],
    ['CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:N/I:N/A:N', 0],
    ['CVSS:3.1/AV:P/AC:H/PR:H/UI:R/S:U/C:L/I:N/A:N', 1.6],
  ])('%s → %s', (vector, score) => {
    expect(cvss3BaseScore(vector)).toBe(score);
  });

  it('rejects malformed and v4 vectors', () => {
    expect(cvss3BaseScore('CVSS:4.0/AV:N/AC:L/AT:N/PR:N/UI:N/VC:H/VI:H/VA:H/SC:N/SI:N/SA:N')).toBeNull();
    expect(cvss3BaseScore('garbage')).toBeNull();
    expect(cvss3BaseScore('CVSS:3.1/AV:X/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H')).toBeNull();
  });

  it('qualitative rating scale', () => {
    expect(severityFromScore(9.0)).toBe('CRITICAL');
    expect(severityFromScore(7.0)).toBe('HIGH');
    expect(severityFromScore(4.0)).toBe('MODERATE');
    expect(severityFromScore(0.1)).toBe('LOW');
    expect(severityFromScore(0)).toBe('UNRATED');
  });
});

describe('OSV range evaluation', () => {
  const semverRange = {
    ranges: [{ type: 'SEMVER' as const, events: [{ introduced: '0' }, { fixed: '4.17.21' }] }],
  };
  it.each([
    ['4.17.20', true],
    ['4.17.21', false],
    ['5.0.0', false],
    ['0.0.1', true],
  ])('npm %s affected=%s', (v, expected) => {
    expect(isAffected('npm', v, semverRange)).toBe(expected);
  });

  it('multiple introduced/fixed pairs', () => {
    const a = {
      ranges: [{ type: 'SEMVER' as const, events: [{ introduced: '1.0.0' }, { fixed: '1.2.0' }, { introduced: '2.0.0' }, { fixed: '2.0.5' }] }],
    };
    expect(isAffected('npm', '0.9.0', a)).toBe(false);
    expect(isAffected('npm', '1.1.0', a)).toBe(true);
    expect(isAffected('npm', '1.5.0', a)).toBe(false);
    expect(isAffected('npm', '2.0.4', a)).toBe(true);
    expect(isAffected('npm', '2.0.5', a)).toBe(false);
  });

  it('last_affected is inclusive', () => {
    const a = { ranges: [{ type: 'ECOSYSTEM' as const, events: [{ introduced: '0' }, { last_affected: '2.0.0' }] }] };
    expect(isAffected('npm', '2.0.0', a)).toBe(true);
    expect(isAffected('npm', '2.0.1', a)).toBe(false);
  });

  it('PEP 440 ordering for PyPI (pre-releases, post-releases)', () => {
    const a = { ranges: [{ type: 'ECOSYSTEM' as const, events: [{ introduced: '0' }, { fixed: '2.31.0' }] }] };
    expect(isAffected('PyPI', '2.30.0', a)).toBe(true);
    expect(isAffected('PyPI', '2.31.0rc1', a)).toBe(true);
    expect(isAffected('PyPI', '2.31.0', a)).toBe(false);
    expect(isAffected('PyPI', '2.31.0.post1', a)).toBe(false);
    expect(isAffected('PyPI', '2.4', a)).toBe(true);
  });

  it('explicit versions list', () => {
    expect(isAffected('npm', '1.0.0', { versions: ['1.0.0'] })).toBe(true);
  });

  it('describes ranges for display', () => {
    expect(describeRanges({ ranges: [{ type: 'SEMVER', events: [{ introduced: '1.0.0' }, { fixed: '1.2.3' }] }] })).toEqual(['>=1.0.0 <1.2.3']);
    expect(describeRanges({ ranges: [{ type: 'SEMVER', events: [{ introduced: '0' }] }] })).toEqual(['all versions']);
  });

  it('GHSA vulnerable_version_range', () => {
    expect(matchesGhsaRange('npm', '1.5.0', '>= 1.0.0, < 1.6.0')).toBe(true);
    expect(matchesGhsaRange('npm', '1.6.0', '>= 1.0.0, < 1.6.0')).toBe(false);
    expect(matchesGhsaRange('PyPI', '2.0', '<= 2.0')).toBe(true);
    expect(matchesGhsaRange('npm', '3.0.0', '= 3.0.0')).toBe(true);
    expect(recordAffectsVersion('npm', '1.0.0', { ranges: [], versions: [], rangesText: ['< 1.0.1'] })).toBe(true);
  });
});

describe('advisory normalisation', () => {
  it('OSV with GHSA database severity: uses source label, keeps vector and computed score', () => {
    const n = normalizeOsv({
      id: 'GHSA-xxxx-yyyy-zzzz',
      modified: '2024-01-02T00:00:00Z',
      published: '2024-01-01T00:00:00Z',
      aliases: ['CVE-2024-0001'],
      summary: 'Prototype pollution',
      severity: [{ type: 'CVSS_V3', score: 'CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H' }],
      database_specific: { severity: 'HIGH' },
      affected: [{ package: { ecosystem: 'npm', name: 'lodash' }, ranges: [{ type: 'SEMVER', events: [{ introduced: '0' }, { fixed: '4.17.21' }] }] }],
    });
    expect(n).toMatchObject({ severity: 'HIGH', severitySource: 'DATABASE', cvssScore: 9.8, canonicalId: 'GHSA-xxxx-yyyy-zzzz', malicious: false });
    expect(n.affected[0]).toMatchObject({ ecosystem: 'npm', packageName: 'lodash', patched: ['4.17.21'] });
  });

  it('derives severity from CVSS v3 only when no label exists', () => {
    const n = normalizeOsv({ id: 'PYSEC-2024-1', modified: '2024-01-01T00:00:00Z', aliases: ['CVE-2024-9'], severity: [{ type: 'CVSS_V3', score: 'CVSS:3.1/AV:N/AC:L/PR:N/UI:R/S:C/C:L/I:L/A:N' }] });
    expect(n).toMatchObject({ severity: 'MODERATE', severitySource: 'CVSS_V3', cvssScore: 6.1, canonicalId: 'CVE-2024-9' });
  });

  it('never invents severity: CVSS v4 only without a label stays UNRATED', () => {
    const n = normalizeOsv({ id: 'OSV-1', modified: '2024-01-01T00:00:00Z', severity: [{ type: 'CVSS_V4', score: 'CVSS:4.0/AV:N/AC:L/AT:N/PR:N/UI:N/VC:H/VI:H/VA:H/SC:N/SI:N/SA:N' }] });
    expect(n).toMatchObject({ severity: 'UNRATED', severitySource: 'NONE', cvssScore: null });
    expect(n.cvssVector).toMatch(/^CVSS:4.0/);
  });

  it('flags malicious-package advisories and normalises PyPI names', () => {
    const n = normalizeOsv({ id: 'MAL-2024-123', modified: '2024-01-01T00:00:00Z', summary: 'Malicious code in reqeusts (PyPI)', affected: [{ package: { ecosystem: 'PyPI', name: 'Reqeusts_Lib' }, versions: ['1.0'] }] });
    expect(n.malicious).toBe(true);
    expect(n.affected[0]!.packageName).toBe('reqeusts-lib');
  });

  it('ignores unsupported ecosystems', () => {
    const n = normalizeOsv({ id: 'GO-1', modified: '2024-01-01T00:00:00Z', affected: [{ package: { ecosystem: 'Go', name: 'x' } }] });
    expect(n.affected).toEqual([]);
  });

  it('GHSA REST advisory normalisation', () => {
    const n = normalizeGhsa({
      ghsa_id: 'GHSA-aaaa-bbbb-cccc',
      cve_id: 'CVE-2024-1234',
      summary: 's',
      description: 'd',
      severity: 'medium',
      type: 'reviewed',
      published_at: '2024-01-01T00:00:00Z',
      updated_at: '2024-01-02T00:00:00Z',
      withdrawn_at: null,
      vulnerabilities: [{ package: { ecosystem: 'pip', name: 'Django' }, vulnerable_version_range: '< 4.2.8', first_patched_version: '4.2.8' }],
    });
    expect(n).toMatchObject({ severity: 'MODERATE', aliases: ['CVE-2024-1234'] });
    expect(n.affected[0]).toMatchObject({ ecosystem: 'PyPI', packageName: 'django', rangesText: ['< 4.2.8'], patched: ['4.2.8'] });
  });
});
