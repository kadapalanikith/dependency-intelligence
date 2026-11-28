import semver from 'semver';
import { major as pepMajor } from '@renovatebot/pep440';
import type { Prisma } from '@di/db';
import { computeRisk, RISK_WEIGHTS, type RiskInput } from '@di/engine';
import type { RiskJob, Severity } from '@di/shared-types';
import type { WorkerContext } from '../context.js';

function majorOf(ecosystem: 'npm' | 'PyPI', v: string): number | null {
  try {
    if (ecosystem === 'npm') {
      const c = semver.coerce(v);
      return c ? c.major : null;
    }
    const m = pepMajor(v);
    return typeof m === 'number' ? m : null;
  } catch {
    return null;
  }
}

/** Build the evidence for one project from stored data only. */
export async function riskInputFor(ctx: WorkerContext, organizationId: string, projectId: string): Promise<RiskInput> {
  const deps = await ctx.prisma.projectDependency.findMany({
    where: { organizationId, projectId, removedAt: null },
    include: {
      package: true,
      findings: { where: { resolvedAt: null, advisory: { withdrawnAt: null } }, include: { advisory: { select: { sourceId: true, severity: true, malicious: true } } } },
    },
  });
  const vulnSeen = new Set<string>();
  const vulnerabilities: RiskInput['vulnerabilities'] = [];
  const deprecated = new Set<string>();
  const behind = new Map<string, RiskInput['majorVersionsBehind'][number]>();
  const stale = new Map<string, RiskInput['stalePackages'][number]>();
  const staleBefore = Date.now() - RISK_WEIGHTS.staleAfterDays * 86_400_000;
  for (const d of deps) {
    for (const f of d.findings) {
      const k = `${f.advisory.sourceId}|${d.package.name}`;
      if (vulnSeen.has(k)) continue;
      vulnSeen.add(k);
      vulnerabilities.push({ severity: f.advisory.severity as Severity, malicious: f.advisory.malicious, packageName: d.package.name, advisoryId: f.advisory.sourceId });
    }
    if (d.package.deprecated) deprecated.add(d.package.name);
    if (d.version && d.package.latestVersion) {
      const a = majorOf(d.package.ecosystem, d.version);
      const b = majorOf(d.package.ecosystem, d.package.latestVersion);
      if (a !== null && b !== null && b > a) behind.set(d.package.name, { packageName: d.package.name, installed: d.version, latest: d.package.latestVersion });
    }
    if (d.package.lastReleaseAt && d.package.lastReleaseAt.getTime() < staleBefore && d.direct !== false) {
      stale.set(d.package.name, { packageName: d.package.name, lastReleaseAt: d.package.lastReleaseAt });
    }
  }
  const services = await ctx.prisma.service.findMany({ where: { organizationId, projectId }, select: { name: true, status: true, providerSlug: true } });
  const slugs = [...new Set(services.map((s) => s.providerSlug).filter((x): x is string => !!x))];
  const providerIncidents = slugs.length
    ? await ctx.prisma.providerIncident.findMany({
        where: { provider: { slug: { in: slugs } }, isMaintenance: false, status: { in: ['INVESTIGATING', 'IDENTIFIED', 'MONITORING'] } },
        include: { provider: { select: { name: true } } },
      })
    : [];
  return {
    vulnerabilities,
    deprecatedPackages: [...deprecated],
    majorVersionsBehind: [...behind.values()],
    stalePackages: [...stale.values()],
    services: services.map((s) => ({ name: s.name, status: s.status })),
    providerIncidents: providerIncidents.map((p) => ({ provider: p.provider.name, title: p.title })),
  };
}

/** Store a snapshot when the score or evidence changed, or at least daily for history. */
export async function runRisk(ctx: WorkerContext, job: RiskJob) {
  const projects = await ctx.prisma.project.findMany({
    where: { organizationId: job.organizationId, ...(job.projectIds?.length ? { id: { in: job.projectIds } } : {}) },
    select: { id: true },
  });
  let written = 0;
  for (const p of projects) {
    const r = computeRisk(await riskInputFor(ctx, job.organizationId, p.id));
    const last = await ctx.prisma.riskSnapshot.findFirst({ where: { projectId: p.id }, orderBy: { computedAt: 'desc' } });
    const same = last && last.score === r.score && JSON.stringify(last.factors) === JSON.stringify(r.factors);
    if (same && Date.now() - last.computedAt.getTime() < 86_400_000) continue;
    await ctx.prisma.riskSnapshot.create({
      data: { organizationId: job.organizationId, projectId: p.id, score: r.score, level: r.level, factors: r.factors as unknown as Prisma.InputJsonValue },
    });
    written++;
  }
  return { projects: projects.length, snapshots: written };
}

/** Daily: refresh every organization's risk so history has at least one point per day. */
export async function runRiskForAll(ctx: WorkerContext) {
  const orgs = await ctx.prisma.organization.findMany({ select: { id: true } });
  for (const o of orgs) await ctx.enqueue.risk({ organizationId: o.id });
  return { organizations: orgs.length };
}
