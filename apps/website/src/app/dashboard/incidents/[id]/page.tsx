'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { RouteMap } from '@/components/route-map';
import { Badge, Button, buttonClass, cn, DetailSkeleton, duration, ErrorState, FormError, PageHeader, Panel, SeverityBadge, Stat, fmtDate, titleCase } from '@/components/ui';
import { api, canWrite, errorMessage, useOrg } from '@/lib/session';

const KIND_LABEL = { OUTAGE: 'Outage', DEGRADATION: 'Degradation', VULNERABILITY: 'Vulnerability', PROVIDER: 'Provider-reported', DEPRECATION: 'Deprecation' } as const;
const PARENT = { href: '/dashboard/incidents', label: 'Incidents' };

export default function IncidentDetail() {
  const { id } = useParams<{ id: string }>();
  const { orgId, org } = useOrg();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['incident', orgId, id], queryFn: () => api.incidents.get(orgId, id), refetchInterval: 30_000 });
  const resolve = useMutation({ mutationFn: () => api.incidents.resolve(orgId, id), onSuccess: (d) => qc.setQueryData(['incident', orgId, id], d) });
  if (q.isError && !q.data)
    return (
      <>
        <PageHeader title="Incident" parent={PARENT} />
        <ErrorState error={q.error} retry={() => q.refetch()} />
      </>
    );
  if (!q.data) return <DetailSkeleton />;
  const i = q.data;
  const events = i.events ?? [];
  return (
    <>
      <PageHeader
        title={i.title}
        parent={PARENT}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <SeverityBadge severity={i.severity} />
            <Badge className="bg-surface text-muted">{KIND_LABEL[i.kind]}</Badge>
            {i.summary ? <span>{i.summary}</span> : null}
          </span>
        }
        actions={i.status !== 'RESOLVED' && canWrite(org?.role) ? <Button onClick={() => resolve.mutate()} disabled={resolve.isPending}>{resolve.isPending ? 'Resolving…' : 'Mark resolved'}</Button> : null}
      >
        <div className="mt-5 grid grid-cols-2 gap-x-6 border-t border-line pt-3 sm:grid-cols-4">
          <Stat label="Status" value={titleCase(i.status)} tone={i.status === 'OPEN' ? 'down' : i.status === 'MONITORING' ? 'warn' : 'ok'} />
          <Stat label={i.resolvedAt ? 'Lasted' : 'Open for'} value={duration(i.openedAt, i.resolvedAt)} />
          <Stat label="Projects affected" value={i.affectedProjects.length} />
          <Stat label="Opened" value={<span className="text-base">{fmtDate(i.openedAt)}</span>} />
        </div>
      </PageHeader>
      <div className="mb-4 empty:hidden">
        <FormError message={resolve.isError ? errorMessage(resolve.error) : null} />
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <Panel title="Timeline" note={events.length > 1 ? 'Gaps show the time between updates.' : undefined}>
          {!events.length ? (
            <p className="text-[13px] text-muted">No events recorded yet.</p>
          ) : (
            <ol>
              {events.map((e, n) => {
                const prev = events[n - 1];
                const last = n === events.length - 1;
                return (
                  <li key={e.id} className="relative pl-8">
                    <span className={cn('absolute left-[7px] w-0.5 bg-line-strong', n === 0 ? 'top-4' : 'top-0', last ? (n === 0 ? 'hidden' : 'h-10') : 'bottom-0')} aria-hidden />
                    {prev ? <p className="py-2 text-xs text-subtle">{duration(prev.at, e.at)} later</p> : null}
                    <div className="relative pb-1">
                      <span className={cn('absolute -left-8 top-0.5 h-4 w-4 border-[3px] border-surface', last ? 'bg-accent' : 'bg-subtle')} aria-hidden />
                      <p className="text-sm font-semibold">{titleCase(e.type)}</p>
                      <p className="text-[13px] text-muted">{e.message}</p>
                      <time dateTime={e.at} className="text-xs text-subtle">{fmtDate(e.at)}</time>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </Panel>
        <Panel title="What it reaches" className="self-start">
          <RouteMap
            origin={{ id: i.id, label: KIND_LABEL[i.kind], sub: i.resolvedAt ? 'Resolved' : 'Ongoing' }}
            stops={i.affectedProjects.map((p) => ({ id: p.id, label: p.name, href: `/dashboard/projects/${p.id}`, sub: 'Project' }))}
            empty="No projects are linked to this incident."
          />
          <div className="mt-5 flex flex-wrap gap-2 empty:hidden">
            {i.serviceId ? <Link className={buttonClass({ variant: 'secondary' })} href={`/dashboard/monitoring?service=${i.serviceId}`}>View service observations</Link> : null}
            {i.advisoryId ? <Link className={buttonClass({ variant: 'secondary' })} href={`/dashboard/vulnerabilities/${i.advisoryId}`}>View advisory and impact</Link> : null}
          </div>
          {i.kind === 'PROVIDER' ? <p className="mt-4 text-[13px] text-muted">This incident was reported by the provider’s official status page; it is not based on our own observations.</p> : null}
        </Panel>
      </div>
    </>
  );
}
