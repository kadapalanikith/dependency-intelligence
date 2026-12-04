'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { HEALTH_STATUSES, SEVERITIES, overviewFinding, type HealthStatus, type Severity } from '@di/shared-types';
import { SeverityGlyph } from '@/components/glyphs';
import { LoadMap } from '@/components/load-map';
import { buttonClass, EmptyState, ErrorState, PageHeader, Panel, SeverityBadge, Skeleton, Stat, StatusDot, statusLabel, timeAgo, titleCase } from '@/components/ui';
import { api, useOrg } from '@/lib/session';

const SEV_TEXT: Record<Severity, string> = { CRITICAL: 'text-down', HIGH: 'text-suspect', MODERATE: 'text-warn', LOW: 'text-accent', UNRATED: 'text-unknown' };

export default function Overview() {
  const { orgId } = useOrg();
  const q = useQuery({ queryKey: ['overview', orgId], queryFn: () => api.organizations.overview(orgId), refetchInterval: 60_000 });
  const prov = useQuery({ queryKey: ['provider-incidents', orgId, 'relevant'], queryFn: () => api.incidents.providerIncidents(orgId, { scope: 'relevant' }) });

  const o = q.data;
  if (q.isError && !o) return (<><PageHeader title="Overview" /><ErrorState error={q.error} retry={() => q.refetch()} /></>);
  const vulnTotal = o ? SEVERITIES.reduce((s, k) => s + o.vulnerabilitiesBySeverity[k], 0) : 0;
  const vulnMax = o ? Math.max(1, ...SEVERITIES.map((k) => o.vulnerabilitiesBySeverity[k])) : 1;
  const down = o ? o.servicesByStatus.CONFIRMED_OUTAGE + o.servicesByStatus.SUSPECTED_OUTAGE : 0;
  const activeProv = (prov.data ?? []).filter((p) => !p.resolvedAt && !['RESOLVED', 'COMPLETED', 'SCHEDULED'].includes(p.status));
  const loaded = o?.topRisks.some((r) => r.factors.length);

  return (
    <>
      <PageHeader title="Overview" lead={o ? overviewFinding(o) : <Skeleton className="h-9 w-[min(36rem,80vw)]" />}>
        <div className="mt-6 grid grid-cols-2 gap-x-6 gap-y-2 border-t border-line pt-4 sm:grid-cols-3 xl:grid-cols-6">
          {o ? (
            <>
              <Stat label="Projects" value={o.projects} href="/dashboard/projects" />
              <Stat label="Packages tracked" value={o.dependencies.toLocaleString()} href="/dashboard/dependencies" />
              <Stat label="Open findings" value={vulnTotal} href="/dashboard/vulnerabilities" hint={`${o.vulnerabilitiesBySeverity.CRITICAL} critical, ${o.vulnerabilitiesBySeverity.HIGH} high`} />
              <Stat label="Services watched" value={o.services} href="/dashboard/monitoring" hint={down ? `${down} down or suspected` : 'none down'} />
              <Stat label="Open incidents" value={o.openIncidents} href="/dashboard/incidents" />
              <Stat label="Provider incidents" value={o.activeProviderIncidents} hint="affecting your providers" />
            </>
          ) : (
            Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="space-y-2 py-1.5">
                <Skeleton className="w-20" />
                <Skeleton className="h-8 w-12" />
              </div>
            ))
          )}
        </div>
        {!o ? (
          <Skeleton className="mt-6 h-64" />
        ) : o.topRisks.length === 0 ? (
          <div className="mt-4">
            <EmptyState title="No projects yet" description="Create a project and connect a repository or register dependencies. The load map draws itself from the first evidence found." action={<Link href="/dashboard/projects" className={buttonClass()}>Set up a project</Link>} />
          </div>
        ) : loaded ? (
          <div className="mt-7">
            <LoadMap risks={o.topRisks} />
          </div>
        ) : null}
      </PageHeader>

      <div className="grid gap-6 lg:grid-cols-2 xl:grid-cols-[1fr_1fr_1.2fr]">
        <Panel title="Findings by severity" actions={<Link href="/dashboard/vulnerabilities" className="text-[13px] text-accent hover:underline">View findings</Link>}>
          {!o ? (
            <Skeleton className="h-40" />
          ) : vulnTotal === 0 ? (
            <p className="text-[13px] text-muted">No open findings for dependencies with a known installed version.</p>
          ) : (
            <ul className="space-y-1">
              {SEVERITIES.map((s) => (
                <li key={s}>
                  <Link href={`/dashboard/vulnerabilities?severity=${s}`} className="-mx-2 grid grid-cols-[104px_minmax(0,1fr)_40px] items-center gap-3 rounded-md px-2 py-1.5 text-[13px] hover:bg-sunken">
                    <span className="flex items-center gap-2"><SeverityGlyph severity={s} className={SEV_TEXT[s]} />{titleCase(s)}</span>
                    <span className="h-2"><span className="block h-full rounded-r-full bg-accent" style={{ width: `${(o.vulnerabilitiesBySeverity[s] / vulnMax) * 100}%` }} /></span>
                    <span className="tabular text-right font-semibold">{o.vulnerabilitiesBySeverity[s]}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Service health" actions={<Link href="/dashboard/monitoring" className="text-[13px] text-accent hover:underline">Open monitoring</Link>}>
          {!o ? (
            <Skeleton className="h-40" />
          ) : o.services === 0 ? (
            <p className="text-[13px] text-muted">No services registered. <Link className="text-accent underline" href="/dashboard/monitoring">Register a service</Link></p>
          ) : (
            <ul className="divide-y divide-line">
              {HEALTH_STATUSES.filter((s) => o.servicesByStatus[s] > 0).map((s: HealthStatus) => (
                <li key={s} className="flex items-center justify-between py-2.5 text-[13px]">
                  <span className="flex items-center gap-2.5"><StatusDot status={s} /><span aria-hidden>{statusLabel(s)}</span></span>
                  <span className="tabular font-semibold">{o.servicesByStatus[s]}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Recent incidents" className="lg:col-span-2 xl:col-span-1 xl:row-span-2" actions={<Link href="/dashboard/incidents" className="text-[13px] text-accent hover:underline">All incidents</Link>} flush>
          {!o ? (
            <div className="space-y-3 p-4">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-10" />)}</div>
          ) : o.recentIncidents.length === 0 ? (
            <EmptyState tone="clear" title="No incidents" description="Incidents open automatically from confirmed outages, critical advisories and provider reports." />
          ) : (
            <ul className="divide-y divide-line">
              {o.recentIncidents.map((i) => (
                <li key={i.id}>
                  <Link href={`/dashboard/incidents/${i.id}`} className="flex items-start justify-between gap-4 px-4 py-3 transition-colors hover:bg-sunken">
                    <span className="min-w-0">
                      <span className="block text-sm font-medium">{i.title}</span>
                      <span className="text-xs text-muted">{titleCase(i.status)}, opened {timeAgo(i.openedAt)}</span>
                    </span>
                    <SeverityBadge severity={i.severity} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Reported by your providers" className="lg:col-span-2" note="From official status pages, separate from our own checks." flush>
          {prov.isLoading ? (
            <div className="p-4"><Skeleton className="h-16" /></div>
          ) : prov.isError ? (
            <ErrorState error={prov.error} retry={() => prov.refetch()} />
          ) : activeProv.length === 0 ? (
            <p className="px-4 py-4 text-[13px] text-muted">No active incidents reported by providers your services use.</p>
          ) : (
            <ul className="divide-y divide-line">
              {activeProv.slice(0, 6).map((p) => (
                <li key={p.id} className="px-4 py-3">
                  <p className="text-sm font-medium">{p.providerName}: {p.title}</p>
                  <p className="text-xs text-muted">{titleCase(p.status)} since {timeAgo(p.startedAt)}. {p.url ? <a href={p.url} target="_blank" rel="noreferrer noopener" className="text-accent underline">Provider report</a> : null}</p>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}
