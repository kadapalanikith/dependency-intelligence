'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { Suspense } from 'react';
import { Badge, Button, duration, EmptyState, ErrorState, FilterBar, PageHeader, Pagination, Panel, Select, SeverityBadge, Table, TableSkeleton, Td, Th, titleCase, Tr, fmtDate, timeAgo } from '@/components/ui';
import { api, useOrg } from '@/lib/session';
import { useUrlState } from '@/lib/use-url-state';
import { IncidentLanes } from './timeline';

const DEFAULTS = { status: '', kind: '', page: '1' };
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
  const [s, set] = useUrlState(DEFAULTS);
  const q = useQuery({ queryKey: ['incidents', orgId, s], queryFn: () => api.incidents.list(orgId, { ...s, pageSize: 50 }), placeholderData: keepPreviousData, refetchInterval: 30_000 });
  const filtered = Boolean(s.status || s.kind);

  return (
    <>
      <PageHeader title="Incidents" description="Opened automatically from confirmed or suspected outages, critical and malicious advisories, and provider-reported incidents affecting your services.">
        {q.data ? <IncidentLanes items={q.data.items} /> : null}
      </PageHeader>
      <FilterBar active={filtered} onClear={() => set(DEFAULTS)}>
        <Select aria-label="Status" value={s.status} onChange={(e) => set({ status: e.target.value })} className="w-36">
          <option value="">All statuses</option><option value="OPEN">Open</option><option value="MONITORING">Monitoring</option><option value="RESOLVED">Resolved</option>
        </Select>
        <Select aria-label="Kind" value={s.kind} onChange={(e) => set({ kind: e.target.value })} className="w-44">
          <option value="">All kinds</option>
          {Object.entries(KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
      </FilterBar>
      <Panel flush>
        {q.isLoading ? (
          <TableSkeleton cols={6} />
        ) : q.isError ? (
          <ErrorState error={q.error} retry={() => q.refetch()} />
        ) : !q.data?.items.length ? (
          <EmptyState tone={filtered ? 'open' : 'clear'} title={filtered ? 'No incidents match these filters' : 'No incidents'} description={filtered ? undefined : 'Nothing has crossed an incident threshold.'} action={filtered ? <Button variant="secondary" onClick={() => set(DEFAULTS)}>Show all incidents</Button> : null} />
        ) : (
          <>
            <Table stack>
              <thead><tr><Th>Incident</Th><Th>Kind</Th><Th>Severity</Th><Th>Status</Th><Th>Affected projects</Th><Th>Opened</Th><Th>Duration</Th></tr></thead>
              <tbody>
                {q.data.items.map((i) => (
                  <Tr key={i.id}>
                    <Td className="max-w-md"><div><Link href={`/dashboard/incidents/${i.id}`} className="font-medium hover:underline">{i.title}</Link><p className="line-clamp-1 text-xs text-muted">{i.summary}</p></div></Td>
                    <Td label="Kind" className="text-xs">{KIND_LABEL[i.kind]}</Td>
                    <Td label="Severity"><SeverityBadge severity={i.severity} /></Td>
                    <Td label="Status"><Badge className={STATUS_CLS[i.status]}>{titleCase(i.status)}</Badge></Td>
                    <Td label="Projects" className="text-xs">{i.affectedProjects.map((p) => p.name).join(', ') || '—'}</Td>
                    <Td label="Opened" className="whitespace-nowrap text-xs text-muted"><span title={fmtDate(i.openedAt)}>{timeAgo(i.openedAt)}</span></Td>
                    <Td label="Duration" className="tabular whitespace-nowrap text-xs">{duration(i.openedAt, i.resolvedAt)}</Td>
                  </Tr>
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
