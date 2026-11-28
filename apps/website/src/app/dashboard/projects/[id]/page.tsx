'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { RiskHistoryChart } from '@/components/charts';
import { RISK_DISCLAIMER, RiskBar, RiskFactors } from '@/components/risk';
import { Button, EmptyState, ErrorState, Mono, PageHeader, Panel, Skeleton, Stat, StatusBadge, Table, Td, Th, timeAgo } from '@/components/ui';
import { api, canWrite, useOrg } from '@/lib/session';

export default function ProjectDetail() {
  const { id } = useParams<{ id: string }>();
  const { orgId, org } = useOrg();
  const router = useRouter();
  const qc = useQueryClient();
  const p = useQuery({ queryKey: ['project', orgId, id], queryFn: () => api.projects.get(orgId, id) });
  const risk = useQuery({ queryKey: ['project-risk', orgId, id], queryFn: () => api.projects.risk(orgId, id) });
  const services = useQuery({ queryKey: ['services', orgId, id], queryFn: () => api.services.list(orgId, { projectId: id }) });
  const repos = useQuery({ queryKey: ['repositories', orgId], queryFn: () => api.github.repositories(orgId) });
  const remove = useMutation({
    mutationFn: () => api.projects.remove(orgId, id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['projects', orgId] });
      router.replace('/dashboard/projects');
    },
  });

  if (p.isError) return <ErrorState error={p.error} retry={() => p.refetch()} />;
  const projectRepos = (repos.data ?? []).filter((r) => r.projectId === id);

  return (
    <>
      <PageHeader
        title={p.data?.name ?? '…'}
        description={p.data?.description ?? undefined}
        actions={
          <>
            <Link href={`/dashboard/dependencies?projectId=${id}`} className="text-[13px] text-accent hover:underline">Dependencies →</Link>
            {canWrite(org?.role) ? (
              <Button variant="secondary" size="sm" onClick={() => confirm('Delete this project and its dependencies and services?') && remove.mutate()}>
                Delete
              </Button>
            ) : null}
          </>
        }
      />
      <div className="grid grid-cols-2 overflow-hidden rounded-lg border border-line bg-surface sm:grid-cols-4">
        {p.data ? (
          <>
            <Stat label="Repositories" value={p.data.counts.repositories} />
            <Stat label="Dependencies" value={p.data.counts.dependencies} />
            <Stat label="Services" value={p.data.counts.services} />
            <Stat label="Open incidents" value={p.data.counts.openIncidents} tone={p.data.counts.openIncidents ? 'down' : undefined} />
          </>
        ) : (
          <Skeleton className="col-span-4 m-4 h-10" />
        )}
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Panel title="Risk">
          {risk.data ? (
            <>
              <RiskBar score={risk.data.score} level={risk.data.level} />
              <p className="mt-1 text-xs text-subtle">
                Computed {timeAgo(risk.data.computedAt)}
                {risk.data.previousScore !== null ? ` · previously ${risk.data.previousScore}` : ''}
              </p>
              <div className="mt-3">
                <RiskFactors factors={risk.data.factors} />
              </div>
              <p className="mt-3 text-[11px] text-subtle">{RISK_DISCLAIMER}</p>
            </>
          ) : (
            <Skeleton className="h-24" />
          )}
        </Panel>
        <Panel title="Risk history">
          {risk.data && risk.data.history.length > 1 ? <RiskHistoryChart data={risk.data.history} /> : <p className="text-[13px] text-muted">History appears once at least two risk snapshots exist.</p>}
        </Panel>
        <Panel title="Services" flush actions={<Link href="/dashboard/monitoring" className="text-xs text-accent hover:underline">Monitoring</Link>}>
          {!services.data?.length ? (
            <EmptyState title="No services" description="Register the external APIs and infrastructure this project uses." />
          ) : (
            <Table>
              <tbody>
                {services.data.map((s) => (
                  <tr key={s.id}>
                    <Td>
                      <Link className="font-medium hover:underline" href={`/dashboard/monitoring?service=${s.id}`}>{s.name}</Link>
                      <p className="text-xs text-muted">{s.category.toLowerCase()} · {s.environment.toLowerCase()}</p>
                    </Td>
                    <Td className="text-right"><StatusBadge status={s.status} title={s.statusReason ?? undefined} /></Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Panel>
        <Panel title="Repositories" flush actions={<Link href="/dashboard/settings#github" className="text-xs text-accent hover:underline">Manage</Link>}>
          {!projectRepos.length ? (
            <EmptyState title="No repositories linked" description="Connect GitHub in Settings and link repositories to this project." />
          ) : (
            <Table>
              <thead>
                <tr><Th>Repository</Th><Th>Last scan</Th></tr>
              </thead>
              <tbody>
                {projectRepos.map((r) => (
                  <tr key={r.id}>
                    <Td><Mono>{r.fullName}</Mono></Td>
                    <Td className="text-xs text-muted">{r.lastScan ? `${r.lastScan.status.toLowerCase()} · ${timeAgo(r.lastScan.finishedAt ?? r.lastScan.createdAt)}` : 'never'}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Panel>
      </div>
    </>
  );
}
