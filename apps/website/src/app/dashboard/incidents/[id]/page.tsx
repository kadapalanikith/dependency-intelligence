'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Badge, Button, ErrorState, PageHeader, Panel, SeverityBadge, Skeleton, fmtDate } from '@/components/ui';
import { api, canWrite, useOrg } from '@/lib/session';

export default function IncidentDetail() {
  const { id } = useParams<{ id: string }>();
  const { orgId, org } = useOrg();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['incident', orgId, id], queryFn: () => api.incidents.get(orgId, id), refetchInterval: 30_000 });
  const resolve = useMutation({ mutationFn: () => api.incidents.resolve(orgId, id), onSuccess: (d) => qc.setQueryData(['incident', orgId, id], d) });
  if (q.isError) return <ErrorState error={q.error} retry={() => q.refetch()} />;
  if (!q.data) return <Skeleton className="h-40" />;
  const i = q.data;
  return (
    <>
      <PageHeader
        title={i.title}
        description={<span className="flex items-center gap-2"><SeverityBadge severity={i.severity} /><Badge className="bg-sunken text-muted">{i.kind.toLowerCase()}</Badge><span>{i.status.toLowerCase()} · opened {fmtDate(i.openedAt)}{i.resolvedAt ? ` · resolved ${fmtDate(i.resolvedAt)}` : ''}</span></span>}
        actions={i.status !== 'RESOLVED' && canWrite(org?.role) ? <Button variant="secondary" onClick={() => resolve.mutate()} disabled={resolve.isPending}>Mark resolved</Button> : null}
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Timeline" className="lg:col-span-2">
          <ol className="relative space-y-4 border-l border-line pl-5">
            {(i.events ?? []).map((e) => (
              <li key={e.id} className="relative">
                <span className="absolute -left-[25px] top-1.5 h-2 w-2 rounded-full bg-accent ring-4 ring-surface" aria-hidden />
                <p className="text-[13px]"><span className="font-mono text-[11px] uppercase text-subtle">{e.type.replace(/_/g, ' ').toLowerCase()}</span> — {e.message}</p>
                <p className="text-xs text-subtle">{fmtDate(e.at)}</p>
              </li>
            ))}
          </ol>
        </Panel>
        <Panel title="Impact">
          {i.summary ? <p className="mb-3 text-[13px] text-muted">{i.summary}</p> : null}
          <p className="text-xs font-semibold uppercase tracking-wider text-subtle">Affected projects</p>
          <ul className="mt-1.5 space-y-1 text-[13px]">
            {i.affectedProjects.map((p) => <li key={p.id}><Link className="text-accent hover:underline" href={`/dashboard/projects/${p.id}`}>{p.name}</Link></li>)}
          </ul>
          <div className="mt-4 space-y-1 text-[13px]">
            {i.serviceId ? <Link className="block text-accent hover:underline" href={`/dashboard/monitoring?service=${i.serviceId}`}>View service observations →</Link> : null}
            {i.advisoryId ? <Link className="block text-accent hover:underline" href={`/dashboard/vulnerabilities/${i.advisoryId}`}>View advisory and impact →</Link> : null}
            {i.kind === 'PROVIDER' ? <p className="text-xs text-muted">This incident was reported by the provider’s official status page; it is not based on our own observations.</p> : null}
          </div>
        </Panel>
      </div>
    </>
  );
}
