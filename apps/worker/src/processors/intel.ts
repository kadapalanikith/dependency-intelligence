import { isActiveProviderStatus, normalizeStatuspage, PROVIDERS } from '@di/engine';
import type { PackageMetadataJob, ProviderStatusJob } from '@di/shared-types';
import { fetchJson, type WorkerContext } from '../context.js';

interface NpmAbbrev {
  'dist-tags'?: { latest?: string };
  modified?: string;
  versions?: Record<string, { deprecated?: string }>;
}
interface PyPIJson {
  info: { version: string; classifiers?: string[]; project_urls?: Record<string, string> | null; yanked?: boolean };
  releases?: Record<string, { upload_time_iso_8601?: string; yanked?: boolean }[]>;
}

export interface PackageMeta {
  latestVersion: string | null;
  deprecated: boolean;
  deprecationMessage: string | null;
  lastReleaseAt: Date | null;
}

export async function fetchPackageMeta(ecosystem: 'npm' | 'PyPI', name: string, fetcher: typeof fetchJson = fetchJson): Promise<PackageMeta> {
  if (ecosystem === 'npm') {
    // Abbreviated metadata document (small); `modified` is the registry modification time.
    const doc = await fetcher<NpmAbbrev>(`https://registry.npmjs.org/${name.replace('/', '%2F')}`, { headers: { accept: 'application/vnd.npm.install-v1+json' } });
    const latest = doc['dist-tags']?.latest ?? null;
    const dep = latest ? doc.versions?.[latest]?.deprecated : undefined;
    return { latestVersion: latest, deprecated: !!dep, deprecationMessage: dep ? String(dep).slice(0, 500) : null, lastReleaseAt: doc.modified ? new Date(doc.modified) : null };
  }
  const doc = await fetcher<PyPIJson>(`https://pypi.org/pypi/${encodeURIComponent(name)}/json`);
  const latest = doc.info.version;
  const files = doc.releases?.[latest] ?? [];
  const uploaded = files.map((f) => f.upload_time_iso_8601).filter(Boolean).sort().at(-1);
  // PyPI has no deprecation flag; the "Inactive" trove classifier is the documented signal.
  const inactive = (doc.info.classifiers ?? []).includes('Development Status :: 7 - Inactive');
  return { latestVersion: latest, deprecated: inactive, deprecationMessage: inactive ? 'Marked "Development Status :: 7 - Inactive" on PyPI' : null, lastReleaseAt: uploaded ? new Date(uploaded) : null };
}

export async function runPackageMetadata(ctx: WorkerContext, job: PackageMetadataJob, fetcher: typeof fetchJson = fetchJson) {
  const staleBefore = new Date(Date.now() - ctx.env.PACKAGE_METADATA_INTERVAL_HOURS * 3600_000);
  const pkgs = await ctx.prisma.package.findMany({
    where: {
      dependencies: { some: { removedAt: null } },
      ...(job.packageIds?.length ? { id: { in: job.packageIds } } : { OR: [{ metadataFetchedAt: null }, { metadataFetchedAt: { lt: staleBefore } }] }),
    },
    take: 500,
  });
  let updated = 0;
  const newlyDeprecated: string[] = [];
  for (const p of pkgs) {
    try {
      const m = await fetchPackageMeta(p.ecosystem, p.name, fetcher);
      await ctx.prisma.package.update({ where: { id: p.id }, data: { ...m, metadataFetchedAt: new Date(), metadataError: null } });
      if (m.deprecated && !p.deprecated) newlyDeprecated.push(p.id);
      updated++;
    } catch (e) {
      const status = (e as { status?: number }).status;
      await ctx.prisma.package.update({
        where: { id: p.id },
        data: { metadataFetchedAt: new Date(), metadataError: status === 404 ? 'Package not found in registry' : (e as Error).message.slice(0, 300) },
      });
    }
  }
  // Deprecation alerts, de-duplicated per package per organization.
  if (newlyDeprecated.length) {
    const usage = await ctx.prisma.projectDependency.findMany({
      where: { packageId: { in: newlyDeprecated }, removedAt: null },
      select: { organizationId: true, package: { select: { id: true, name: true, ecosystem: true, deprecationMessage: true } }, project: { select: { name: true } } },
    });
    const byOrgPkg = new Map<string, typeof usage>();
    for (const u of usage) {
      const k = `${u.organizationId}|${u.package.id}`;
      byOrgPkg.set(k, [...(byOrgPkg.get(k) ?? []), u]);
    }
    for (const [k, rows] of byOrgPkg) {
      const [organizationId, packageId] = k.split('|') as [string, string];
      const pkg = rows[0]!.package;
      const projects = [...new Set(rows.map((r) => r.project.name))];
      await ctx.enqueue.notify({
        organizationId,
        event: 'DEPENDENCY_DEPRECATED',
        title: `${pkg.name} (${pkg.ecosystem}) is deprecated`,
        body: `${pkg.deprecationMessage ?? 'The package has been deprecated.'} Used in: ${projects.join(', ')}.`,
        link: `/dashboard/dependencies?q=${encodeURIComponent(pkg.name)}`,
        dedupKey: `deprecated:${packageId}`,
      });
      await ctx.enqueue.risk({ organizationId });
    }
  }
  return { checked: pkgs.length, updated, newlyDeprecated: newlyDeprecated.length };
}

/** Poll official Statuspage v2 feeds; store provider-reported incidents separately from our observations. */
export async function runProviderStatus(ctx: WorkerContext, job: ProviderStatusJob, fetcher: typeof fetchJson = fetchJson) {
  const providers = await ctx.prisma.provider.findMany({ where: job.providerSlug ? { slug: job.providerSlug } : {} });
  // Ensure catalog exists even if seed was not run.
  if (!providers.length && !job.providerSlug) {
    for (const p of PROVIDERS) await ctx.prisma.provider.upsert({ where: { slug: p.slug }, create: { ...p }, update: {} });
    return runProviderStatus(ctx, job, fetcher);
  }
  let changes = 0;
  for (const p of providers) {
    try {
      const [inc, maint] = await Promise.all([
        fetcher<unknown>(`${p.baseUrl}/api/v2/incidents.json`),
        fetcher<unknown>(`${p.baseUrl}/api/v2/scheduled-maintenances.json`).catch(() => ({ scheduled_maintenances: [] })),
      ]);
      const items = [...normalizeStatuspage(inc, 'incidents'), ...normalizeStatuspage(maint, 'scheduled_maintenances')];
      for (const i of items) {
        const prev = await ctx.prisma.providerIncident.findUnique({ where: { providerId_externalId: { providerId: p.id, externalId: i.externalId } } });
        const row = await ctx.prisma.providerIncident.upsert({
          where: { providerId_externalId: { providerId: p.id, externalId: i.externalId } },
          create: { ...i, providerId: p.id, source: `${p.baseUrl}/api/v2` },
          update: { title: i.title, status: i.status, impact: i.impact, components: i.components, resolvedAt: i.resolvedAt, description: i.description, url: i.url },
        });
        const statusChanged = !prev || prev.status !== i.status;
        // Only new/changed incidents that are or were active matter for correlation.
        if (statusChanged && (isActiveProviderStatus(i.status) || (prev && isActiveProviderStatus(prev.status)))) {
          changes++;
          await ctx.enqueue.correlation({ type: 'PROVIDER_INCIDENT', providerIncidentId: row.id });
        }
      }
      await ctx.prisma.provider.update({ where: { id: p.id }, data: { lastPolledAt: new Date(), lastError: null } });
    } catch (e) {
      await ctx.prisma.provider.update({ where: { id: p.id }, data: { lastPolledAt: new Date(), lastError: (e as Error).message.slice(0, 300) } });
      ctx.log.warn({ provider: p.slug, err: (e as Error).message }, 'provider status poll failed');
    }
  }
  return { providers: providers.length, changes };
}
