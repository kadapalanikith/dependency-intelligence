'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { HEALTH_STATUSES, SEVERITIES, type HealthStatus, type Severity } from '@di/shared-types';
import { RiskBar } from '@/components/risk';
import { EmptyState, ErrorState, PageHeader, Panel, Skeleton, Stat, StatusDot, statusLabel, timeAgo } from '@/components/ui';
import { api, useOrg } from '@/lib/session';

const SEV_COLOR: Record<Severity, string> = { CRITICAL: 'bg-down', HIGH: 'bg-suspect', MODERATE: 'bg-warn', LOW: 'bg-accent', UNRATED: 'bg-unknown' };

export default function Overview() {
  const { orgId, org } = useOrg();
  const q = useQuery({ queryKey: ['overview', orgId], queryFn: () => api.organizations.overview(orgId), refetchInterval: 60_000 });
  const prov = useQuery({ queryKey: ['provider-incidents', orgId, 'relevant'], queryFn: () => api.incidents.providerIncidents(orgId, { scope: 'relevant' }) });

  if (q.isError) return <ErrorState error={q.error} retry={() => q.refetch()} />;
  const o = q.data;
  const vulnTotal = o ? SEVERITIES.reduce((s, k) => s + o.vulnerabilitiesBySeverity[k], 0) : 0;
  const down = o ? o.servicesByStatus.CONFIRMED_OUTAGE + o.servicesByStatus.SUSPECTED_OUTAGE : 0;
  const activeProv = (prov.data ?? []).filter((p) => !p.resolvedAt && !['RESOLVED', 'COMPLETED', 'SCHEDULED'].includes(p.status));

  return (
    <>
      <PageHeader title="Overview" description={`Current state of ${org?.name ?? 'your organization'}. Updated every minute.`} />
      <div className="grid grid-cols-2 divide-line overflow-hidden rounded-lg border border-line bg-surface sm:grid-cols-3 lg:grid-cols-6 lg:divide-x [&>*]:border-line max-lg:[&>*]:border-b">
        {o ? (
          <>
            <Stat label="Projects" value={o.projects} />
            <Stat label="Dependencies" value={o.dependencies} />
            <Stat label="Open findings" value={vulnTotal} tone={o.vulnerabilitiesBySeverity.CRITICAL ? 'down' : vulnTotal ? 'warn' : undefined} hint={`${o.vulnerabilitiesBySeverity.CRITICAL} critical · ${o.vulnerabilitiesBySeverity.HIGH} high`} />
            <Stat label="Services" value={o.services} hint={down ? `${down} down or suspected` : 'none down'} tone={down ? 'down' : undefined} />
            <Stat label="Open incidents" value={o.openIncidents} tone={o.openIncidents ? 'warn' : undefined} />
            <Stat label="Provider incidents" value={o.activeProviderIncidents} hint="affecting your providers" />
          </>
        ) : (
          Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="space-y-2 px-4 py-3">
              <Skeleton className="w-16" />
              <Skeleton className="h-7 w-12" />
            </div>
          ))
        )}
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Panel title="Project risk" className="xl:col-span-2" actions={<Link href="/dashboard/analytics" className="text-xs text-accent hover:underline">All projects</Link>} flush>
          {!o ? (
            <div className="space-y-3 p-4">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-8" />)}</div>
          ) : o.topRisks.length === 0 ? (
            <EmptyState title="No projects yet" description="Create a project and connect a repository or register dependencies." />
          ) : (
            <ul className="divide-y divide-line">
              {o.topRisks.map((r) => (
                <li key={r.projectId} className="grid grid-cols-[minmax(0,1fr)_160px] items-center gap-4 px-4 py-2.5">
                  <div className="min-w-0">
                    <Link href={`/dashboard/projects/${r.projectId}`} className="text-[13px] font-medium hover:underline">{r.projectName}</Link>
                    <p className="truncate text-xs text-muted">{r.factors.length ? r.factors.slice(0, 2).map((f) => `${f.label} (+${f.points})`).join(' · ') : 'No risk evidence recorded'}</p>
                  </div>
                  <RiskBar score={r.score} level={r.level} />
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Service health">
          {!o ? (
            <Skeleton className="h-24" />
          ) : o.services === 0 ? (
            <EmptyState title="No services registered" action={<Link className="text-[13px] text-accent hover:underline" href="/dashboard/monitoring">Register a service</Link>} />
          ) : (
            <ul className="space-y-2">
              {HEALTH_STATUSES.filter((s) => o.servicesByStatus[s] > 0).map((s: HealthStatus) => (
                <li key={s} className="flex items-center justify-between text-[13px]">
                  <span className="flex items-center gap-2"><StatusDot status={s} /> {statusLabel(s)}</span>
                  <span className="tabular font-medium">{o.servicesByStatus[s]}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Vulnerabilities by severity" actions={<Link href="/dashboard/vulnerabilities" className="text-xs text-accent hover:underline">View</Link>}>
          {!o ? (
            <Skeleton className="h-24" />
          ) : vulnTotal === 0 ? (
            <p className="text-[13px] text-muted">No open findings for versions with a known installed version.</p>
          ) : (
            <>
              <div className="flex h-2.5 overflow-hidden rounded-full bg-sunken" role="img" aria-label="Severity distribution">
                {SEVERITIES.map((s) => (o.vulnerabilitiesBySeverity[s] ? <div key={s} className={SEV_COLOR[s]} style={{ width: `${(o.vulnerabilitiesBySeverity[s] / vulnTotal) * 100}%` }} /> : null))}
              </div>
              <ul className="mt-3 grid grid-cols-2 gap-1.5 text-[13px]">
                {SEVERITIES.map((s) => (
                  <li key={s} className="flex items-center justify-between gap-2 pr-2">
                    <span className="flex items-center gap-1.5"><span className={`h-2 w-2 rounded-sm ${SEV_COLOR[s]}`} />{s.charAt(0) + s.slice(1).toLowerCase()}</span>
                    <span className="tabular">{o.vulnerabilitiesBySeverity[s]}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Panel>

        <Panel title="Recent incidents" actions={<Link href="/dashboard/incidents" className="text-xs text-accent hover:underline">All incidents</Link>} flush>
          {!o ? (
            <div className="p-4"><Skeleton className="h-20" /></div>
          ) : o.recentIncidents.length === 0 ? (
            <EmptyState title="No incidents" description="Incidents open automatically from confirmed outages, critical advisories and provider reports." />
          ) : (
            <ul className="divide-y divide-line">
              {o.recentIncidents.map((i) => (
                <li key={i.id} className="px-4 py-2.5">
                  <Link href={`/dashboard/incidents/${i.id}`} className="text-[13px] font-medium hover:underline">{i.title}</Link>
                  <p className="text-xs text-muted">{i.status.toLowerCase()} · {i.kind.toLowerCase()} · opened {timeAgo(i.openedAt)}</p>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Provider-reported incidents" flush>
          {prov.isLoading ? (
            <div className="p-4"><Skeleton className="h-16" /></div>
          ) : activeProv.length === 0 ? (
            <p className="px-4 py-4 text-[13px] text-muted">No active incidents reported by providers your services use.</p>
          ) : (
            <ul className="divide-y divide-line">
              {activeProv.slice(0, 6).map((p) => (
                <li key={p.id} className="px-4 py-2.5">
                  <p className="text-[13px] font-medium">{p.providerName}: {p.title}</p>
                  <p className="text-xs text-muted">{p.status.toLowerCase().replace('_', ' ')} · since {timeAgo(p.startedAt)} · {p.url ? <a href={p.url} target="_blank" rel="noreferrer noopener" className="text-accent hover:underline">source</a> : 'status page'}</p>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}
