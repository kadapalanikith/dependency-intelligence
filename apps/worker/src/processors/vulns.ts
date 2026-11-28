import type { Prisma } from '@di/db';
import { normalizeGhsa, normalizeOsv, OSV_ECOSYSTEM, type GhsaGlobalAdvisory, type NormalizedAdvisory, type OsvVulnerability } from '@di/engine';
import type { Ecosystem, VulnSyncJob } from '@di/shared-types';
import { fetchJson, type WorkerContext } from '../context.js';

const OSV = process.env.OSV_API_URL ?? 'https://api.osv.dev';

async function mapLimit<T, R>(items: T[], limit: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (i < items.length) {
        const idx = i++;
        out[idx] = await fn(items[idx]!);
      }
    }),
  );
  return out;
}

/** Insert or update an advisory and its affected ranges; returns its row id. */
export async function upsertAdvisory(ctx: WorkerContext, n: NormalizedAdvisory): Promise<string> {
  const data = {
    source: n.source,
    canonicalId: n.canonicalId,
    aliases: n.aliases,
    summary: n.summary,
    details: n.details,
    severity: n.severity,
    severitySource: n.severitySource,
    cvssScore: n.cvssScore,
    cvssVector: n.cvssVector,
    malicious: n.malicious,
    publishedAt: n.publishedAt,
    modifiedAt: n.modifiedAt,
    withdrawnAt: n.withdrawnAt,
    references: n.references as Prisma.InputJsonValue,
  };
  return ctx.prisma.$transaction(async (tx) => {
    const a = await tx.advisory.upsert({ where: { sourceId: n.sourceId }, create: { sourceId: n.sourceId, ...data }, update: data, select: { id: true } });
    await tx.advisoryAffected.deleteMany({ where: { advisoryId: a.id } });
    if (n.affected.length) {
      await tx.advisoryAffected.createMany({
        data: n.affected.map((x) => ({
          advisoryId: a.id,
          ecosystem: x.ecosystem,
          packageName: x.packageName,
          ranges: (x.ranges ?? []) as unknown as Prisma.InputJsonValue,
          versions: x.versions,
          rangesText: x.rangesText,
          patched: x.patched,
        })),
      });
    }
    return a.id;
  });
}

interface Target {
  packageId: string;
  ecosystem: Ecosystem;
  name: string;
  version: string;
}

export async function runVulnSync(ctx: WorkerContext, job: VulnSyncJob, fetcher: typeof fetchJson = fetchJson) {
  const staleBefore = new Date(Date.now() - ctx.env.VULN_SYNC_INTERVAL_MINUTES * 60_000);
  const packages = await ctx.prisma.package.findMany({
    where: {
      dependencies: { some: { removedAt: null } },
      ...(job.packageIds?.length ? { id: { in: job.packageIds } } : { OR: [{ vulnsCheckedAt: null }, { vulnsCheckedAt: { lt: staleBefore } }] }),
    },
    select: { id: true, ecosystem: true, name: true },
    take: 2000,
  });
  if (!packages.length) return { packages: 0 };
  const pkgById = new Map(packages.map((p) => [p.id, p]));

  const versions = await ctx.prisma.projectDependency.findMany({
    where: { packageId: { in: packages.map((p) => p.id) }, removedAt: null, version: { not: null } },
    select: { packageId: true, version: true },
    distinct: ['packageId', 'version'],
  });
  const targets: Target[] = versions.map((v) => {
    const p = pkgById.get(v.packageId)!;
    return { packageId: p.id, ecosystem: p.ecosystem, name: p.name, version: v.version! };
  });

  // 1. OSV querybatch: which vulnerability ids affect each (package, version)?
  const idsPerTarget: { id: string; modified: string }[][] = [];
  for (let i = 0; i < targets.length; i += 1000) {
    const chunk = targets.slice(i, i + 1000);
    const res = await fetcher<{ results: { vulns?: { id: string; modified: string }[] }[] }>(`${OSV}/v1/querybatch`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ queries: chunk.map((t) => ({ package: { ecosystem: OSV_ECOSYSTEM[t.ecosystem], name: t.name }, version: t.version })) }),
      timeoutMs: 60_000,
    });
    idsPerTarget.push(...res.results.map((r) => r.vulns ?? []));
  }

  // 2. Fetch full records only for advisories that are new or modified since last ingestion.
  const wanted = new Map<string, string>();
  for (const list of idsPerTarget) for (const v of list) wanted.set(v.id, v.modified);
  const known = await ctx.prisma.advisory.findMany({ where: { sourceId: { in: [...wanted.keys()] } }, select: { id: true, sourceId: true, modifiedAt: true, canonicalId: true, withdrawnAt: true, source: true } });
  const knownBySource = new Map(known.map((k) => [k.sourceId, k]));
  const toFetch = [...wanted.entries()].filter(([id, mod]) => {
    const k = knownBySource.get(id);
    return !k || !k.modifiedAt || k.modifiedAt.getTime() < Date.parse(mod);
  });
  await mapLimit(toFetch, 8, async ([id]) => {
    try {
      const v = await fetcher<OsvVulnerability>(`${OSV}/v1/vulns/${encodeURIComponent(id)}`);
      const n = normalizeOsv(v);
      const rowId = await upsertAdvisory(ctx, n);
      knownBySource.set(id, { id: rowId, sourceId: id, modifiedAt: n.modifiedAt, canonicalId: n.canonicalId, withdrawnAt: n.withdrawnAt, source: n.source });
    } catch (e) {
      ctx.log.warn({ id, err: (e as Error).message }, 'failed to fetch OSV advisory');
    }
  });

  // 3. Desired advisory set per (package, version), deduplicated by canonical id (GHSA preferred).
  const desired = new Map<string, Set<string>>();
  targets.forEach((t, i) => {
    const byCanonical = new Map<string, { id: string; source: string }>();
    for (const v of idsPerTarget[i] ?? []) {
      const a = knownBySource.get(v.id);
      if (!a || a.withdrawnAt) continue;
      const cur = byCanonical.get(a.canonicalId);
      if (!cur || (cur.source !== 'GHSA' && a.source === 'GHSA')) byCanonical.set(a.canonicalId, { id: a.id, source: a.source });
    }
    desired.set(`${t.packageId}|${t.version}`, new Set([...byCanonical.values()].map((x) => x.id)));
  });

  // 3b. Optional: GitHub Security Advisory REST API (when a token is configured).
  if (ctx.env.GITHUB_ADVISORY_TOKEN) await mergeGhsa(ctx, targets.slice(0, 200), desired, knownBySource, fetcher);

  // 4. Reconcile findings per tenant dependency.
  const deps = await ctx.prisma.projectDependency.findMany({
    where: { packageId: { in: packages.map((p) => p.id) }, removedAt: null },
    select: { id: true, organizationId: true, packageId: true, version: true, findings: { select: { id: true, advisoryId: true, resolvedAt: true } } },
  });
  const now = new Date();
  const newFindings = new Map<string, string[]>();
  const touchedOrgs = new Set<string>();
  for (const d of deps) {
    const want = d.version ? (desired.get(`${d.packageId}|${d.version}`) ?? new Set<string>()) : new Set<string>();
    for (const f of d.findings) {
      if (!f.resolvedAt && !want.has(f.advisoryId)) {
        await ctx.prisma.finding.update({ where: { id: f.id }, data: { resolvedAt: now } });
        touchedOrgs.add(d.organizationId);
      }
    }
    for (const advisoryId of want) {
      const existing = d.findings.find((f) => f.advisoryId === advisoryId);
      if (existing && !existing.resolvedAt) continue;
      const f = existing
        ? await ctx.prisma.finding.update({ where: { id: existing.id }, data: { resolvedAt: null, firstDetectedAt: now, notifiedAt: null } })
        : await ctx.prisma.finding.create({ data: { organizationId: d.organizationId, dependencyId: d.id, advisoryId } });
      newFindings.set(d.organizationId, [...(newFindings.get(d.organizationId) ?? []), f.id]);
      touchedOrgs.add(d.organizationId);
    }
  }
  await ctx.prisma.package.updateMany({ where: { id: { in: packages.map((p) => p.id) } }, data: { vulnsCheckedAt: now } });
  for (const [organizationId, findingIds] of newFindings) await ctx.enqueue.correlation({ type: 'FINDINGS', organizationId, findingIds });
  for (const organizationId of touchedOrgs) await ctx.enqueue.risk({ organizationId });

  const created = [...newFindings.values()].reduce((s, l) => s + l.length, 0);
  ctx.log.info({ packages: packages.length, targets: targets.length, fetched: toFetch.length, newFindings: created }, 'vulnerability sync complete');
  return { packages: packages.length, targets: targets.length, advisoriesFetched: toFetch.length, newFindings: created };
}

const GHSA_ECO: Record<Ecosystem, string> = { npm: 'npm', PyPI: 'pip' };

async function mergeGhsa(
  ctx: WorkerContext,
  targets: Target[],
  desired: Map<string, Set<string>>,
  known: Map<string, { id: string; canonicalId: string; withdrawnAt: Date | null; source: string; sourceId: string; modifiedAt: Date | null }>,
  fetcher: typeof fetchJson,
) {
  for (const t of targets) {
    try {
      const list = await fetcher<GhsaGlobalAdvisory[]>(
        `https://api.github.com/advisories?ecosystem=${GHSA_ECO[t.ecosystem]}&affects=${encodeURIComponent(`${t.name}@${t.version}`)}&per_page=100`,
        { headers: { authorization: `Bearer ${ctx.env.GITHUB_ADVISORY_TOKEN}`, 'x-github-api-version': '2022-11-28', accept: 'application/vnd.github+json' } },
      );
      const set = desired.get(`${t.packageId}|${t.version}`) ?? new Set<string>();
      const canon = new Set([...known.values()].filter((k) => set.has(k.id)).map((k) => k.canonicalId));
      for (const a of list) {
        if (a.withdrawn_at || canon.has(a.ghsa_id)) continue; // already covered via OSV
        const existing = known.get(a.ghsa_id);
        const id = existing?.id ?? (await upsertAdvisory(ctx, normalizeGhsa(a)));
        set.add(id);
        canon.add(a.ghsa_id);
      }
      desired.set(`${t.packageId}|${t.version}`, set);
    } catch (e) {
      ctx.log.warn({ pkg: t.name, err: (e as Error).message }, 'GHSA query failed');
    }
  }
}
