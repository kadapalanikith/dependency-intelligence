'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Siren } from 'lucide-react';
import Link from 'next/link';
import { Suspense } from 'react';
import { Badge, EmptyState, ErrorState, PageHeader, Pagination, Panel, Select, SeverityBadge, Table, TableSkeleton, Td, Th, fmtDate, timeAgo } from '@/components/ui';
import { api, useOrg } from '@/lib/session';
import { useUrlState } from '@/lib/use-url-state';

const STATUS_CLS = { OPEN: 'bg-down-bg text-down', MONITORING: 'bg-warn-bg text-warn', RESOLVED: 'bg-ok-bg text-ok' } as const;
const KIND_LABEL = { OUTAGE: 'Outage', DEGRADATION: 'Degradation', VULNERABILITY: 'Vulnerability', PROVIDER: 'Provider-reported', DEPRECATION: 'Deprecation' } as const;

export default function IncidentsPage() {
  return (
    <Suspense>
      <Incidents />
    </Suspense>
  );
}

function Incidents() {
  const { orgId } = useOrg();
  const [s, set] = useUrlState({ status: '', kind: '', page: '1' });
  const q = useQuery({ queryKey: ['incidents', orgId, s], queryFn: () => api.incidents.list(orgId, { ...s, pageSize: 50 }), placeholderData: keepPreviousData, refetchInterval: 30_000 });

  return (
    <>
      <PageHeader title="Incidents" description="Opened automatically from confirmed or suspected outages, critical and malicious advisories, and provider-reported incidents affecting your services." />
      <div className="mb-3 flex gap-2">
        <Select aria-label="Status" value={s.status} onChange={(e) => set({ status: e.target.value })} className="w-36">
          <option value="">All statuses</option><option value="OPEN">Open</option><option value="MONITORING">Monitoring</option><option value="RESOLVED">Resolved</option>
        </Select>
        <Select aria-label="Kind" value={s.kind} onChange={(e) => set({ kind: e.target.value })} className="w-44">
          <option value="">All kinds</option>
          {Object.entries(KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
      </div>
      <Panel flush>
        {q.isLoading ? (
          <TableSkeleton cols={6} />
        ) : q.isError ? (
          <ErrorState error={q.error} retry={() => q.refetch()} />
        ) : !q.data?.items.length ? (
          <EmptyState icon={Siren} title="No incidents" description="Nothing has crossed an incident threshold." />
        ) : (
          <>
            <Table>
              <thead><tr><Th>Incident</Th><Th>Kind</Th><Th>Severity</Th><Th>Status</Th><Th>Affected projects</Th><Th>Opened</Th></tr></thead>
              <tbody>
                {q.data.items.map((i) => (
                  <tr key={i.id} className="hover:bg-sunken/60">
                    <Td className="max-w-md"><Link href={`/dashboard/incidents/${i.id}`} className="font-medium hover:underline">{i.title}</Link><p className="line-clamp-1 text-xs text-muted">{i.summary}</p></Td>
                    <Td className="text-xs">{KIND_LABEL[i.kind]}</Td>
                    <Td><SeverityBadge severity={i.severity} /></Td>
                    <Td><Badge className={STATUS_CLS[i.status]}>{i.status.toLowerCase()}</Badge></Td>
                    <Td className="text-xs">{i.affectedProjects.map((p) => p.name).join(', ') || '—'}</Td>
                    <Td className="text-xs text-muted" ><span title={fmtDate(i.openedAt)}>{timeAgo(i.openedAt)}</span></Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <Pagination page={q.data.page} pageSize={q.data.pageSize} total={q.data.total} onPage={(p) => set({ page: String(p) }, false)} />
          </>
        )}
      </Panel>
    </>
  );
}
