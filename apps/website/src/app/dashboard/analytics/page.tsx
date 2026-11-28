'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { TrendsChart } from '@/components/charts';
import { RISK_DISCLAIMER, RiskBar } from '@/components/risk';
import { Button, EmptyState, ErrorState, PageHeader, Panel, Select, Skeleton, Table, TableSkeleton, Td, Th, timeAgo } from '@/components/ui';
import { api, canWrite, useOrg } from '@/lib/session';

export default function Analytics() {
  const { orgId, org } = useOrg();
  const qc = useQueryClient();
  const [days, setDays] = useState(30);
  const trends = useQuery({ queryKey: ['trends', orgId, days], queryFn: () => api.analytics.trends(orgId, days) });
  const risk = useQuery({ queryKey: ['risk', orgId], queryFn: () => api.analytics.risk(orgId) });
  const recompute = useMutation({
    mutationFn: () => api.raw('POST', `/orgs/${orgId}/risk/recompute`, {}),
    onSuccess: () => setTimeout(() => void qc.invalidateQueries({ queryKey: ['risk', orgId] }), 5000),
  });
  const hasActivity = trends.data?.some((d) => d.vulnerabilities || d.incidents);

  return (
    <>
      <PageHeader title="Analytics" description="Trends computed from stored findings, incidents and risk snapshots." />
      <div className="grid gap-4">
        <Panel
          title="New findings and incidents per day"
          actions={
            <Select aria-label="Window" value={days} onChange={(e) => setDays(Number(e.target.value))} className="h-7 w-28 text-xs">
              <option value={7}>7 days</option><option value={30}>30 days</option><option value={90}>90 days</option>
            </Select>
          }
        >
          {trends.isError ? <ErrorState error={trends.error} /> : !trends.data ? <Skeleton className="h-64" /> : hasActivity ? <TrendsChart data={trends.data} /> : <EmptyState title="No activity in this window" />}
        </Panel>
        <Panel
          title="Risk by project"
          flush
          actions={canWrite(org?.role) ? <Button size="sm" variant="ghost" disabled={recompute.isPending} onClick={() => recompute.mutate()}>{recompute.isPending ? 'Queued…' : 'Recompute'}</Button> : null}
        >
          {risk.isLoading ? (
            <TableSkeleton cols={3} />
          ) : !risk.data?.length ? (
            <EmptyState title="No projects" />
          ) : (
            <Table>
              <thead><tr><Th>Project</Th><Th className="w-72">Score</Th><Th>Change</Th><Th>Top factors</Th><Th>Computed</Th></tr></thead>
              <tbody>
                {risk.data.map((r) => (
                  <tr key={r.projectId}>
                    <Td><Link className="font-medium hover:underline" href={`/dashboard/projects/${r.projectId}`}>{r.projectName}</Link></Td>
                    <Td><RiskBar score={r.score} level={r.level} /></Td>
                    <Td className="tabular text-xs">{r.previousScore === null ? '—' : r.score === r.previousScore ? '±0' : r.score > r.previousScore ? <span className="text-down">+{r.score - r.previousScore}</span> : <span className="text-ok">{r.score - r.previousScore}</span>}</Td>
                    <Td className="max-w-md text-xs text-muted">{r.factors.slice(0, 3).map((f) => `${f.label} +${f.points}`).join(' · ') || 'none'}</Td>
                    <Td className="text-xs text-muted">{r.computedAt.startsWith('1970') ? 'not yet' : timeAgo(r.computedAt)}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
          <p className="border-t border-line px-4 py-2 text-[11px] text-subtle">{RISK_DISCLAIMER}</p>
        </Panel>
      </div>
    </>
  );
}
