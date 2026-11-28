'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { Suspense, useEffect, useState } from 'react';
import { Badge, EmptyState, ErrorState, Input, Mono, PageHeader, Pagination, Panel, Select, SeverityBadge, Table, TableSkeleton, Td, Th, timeAgo } from '@/components/ui';
import { api, useOrg } from '@/lib/session';
import { useUrlState } from '@/lib/use-url-state';

const DEFAULTS = { q: '', projectId: '', severity: '', malicious: '', page: '1' };

export default function VulnerabilitiesPage() {
  return (
    <Suspense>
      <Vulnerabilities />
    </Suspense>
  );
}

function Vulnerabilities() {
  const { orgId } = useOrg();
  const [s, set] = useUrlState(DEFAULTS);
  const [search, setSearch] = useState(s.q);
  useEffect(() => {
    const t = setTimeout(() => search !== s.q && set({ q: search }), 300);
    return () => clearTimeout(t);
  }, [search, s.q, set]);
  const projects = useQuery({ queryKey: ['projects', orgId], queryFn: () => api.projects.list(orgId) });
  const q = useQuery({ queryKey: ['vulns', orgId, s], queryFn: () => api.vulnerabilities.list(orgId, { ...s, pageSize: 50 }), placeholderData: keepPreviousData });

  return (
    <>
      <PageHeader title="Vulnerabilities" description="Open findings: advisories from OSV and the GitHub Advisory Database that affect an installed version. Severity is shown exactly as reported by the advisory source." />
      <div className="mb-3 flex flex-wrap gap-2">
        <Input aria-label="Search" placeholder="Package, GHSA or CVE id…" value={search} onChange={(e) => setSearch(e.target.value)} className="w-64" />
        <Select aria-label="Severity" value={s.severity} onChange={(e) => set({ severity: e.target.value })} className="w-36">
          <option value="">All severities</option>
          {['CRITICAL', 'HIGH', 'MODERATE', 'LOW', 'UNRATED'].map((x) => <option key={x} value={x}>{x.charAt(0) + x.slice(1).toLowerCase()}</option>)}
        </Select>
        <Select aria-label="Project" value={s.projectId} onChange={(e) => set({ projectId: e.target.value })} className="w-44">
          <option value="">All projects</option>
          {(projects.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </Select>
        <Select aria-label="Malicious" value={s.malicious} onChange={(e) => set({ malicious: e.target.value })} className="w-40">
          <option value="">All advisories</option>
          <option value="true">Malicious packages</option>
        </Select>
      </div>
      <Panel flush>
        {q.isLoading ? (
          <TableSkeleton cols={6} />
        ) : q.isError ? (
          <ErrorState error={q.error} retry={() => q.refetch()} />
        ) : !q.data?.items.length ? (
          <EmptyState icon={ShieldCheck} title="No open findings" description="No known advisory affects your installed versions. Dependencies without an exact version cannot be matched." />
        ) : (
          <>
            <Table>
              <thead><tr><Th>Advisory</Th><Th>Severity</Th><Th>Package</Th><Th>Fix</Th><Th>Project</Th><Th>Published</Th></tr></thead>
              <tbody className={q.isFetching ? 'opacity-70' : ''}>
                {q.data.items.map((f) => (
                  <tr key={`${f.advisory.id}-${f.dependencyId}`} className="hover:bg-sunken/60">
                    <Td className="max-w-md">
                      <Link href={`/dashboard/vulnerabilities/${f.advisory.id}`} className="hover:underline"><Mono className="font-medium">{f.advisory.sourceId}</Mono></Link>
                      {f.advisory.malicious ? <Badge className="ml-1.5 bg-down-bg text-down">malicious</Badge> : null}
                      <p className="line-clamp-1 text-xs text-muted">{f.advisory.summary ?? f.advisory.aliases.join(', ')}</p>
                    </Td>
                    <Td><SeverityBadge severity={f.advisory.severity} />{f.advisory.cvssScore !== null ? <span className="ml-1.5 tabular text-xs text-muted">{f.advisory.cvssScore.toFixed(1)}</span> : null}</Td>
                    <Td><Mono>{f.packageName}@{f.installedVersion}</Mono></Td>
                    <Td><Mono className="text-xs text-ok">{f.patchedVersions[0] ?? <span className="text-subtle">no fix</span>}</Mono></Td>
                    <Td className="text-[13px]">{f.projectName}{f.repositoryFullName ? <p className="text-xs text-subtle"><Mono>{f.repositoryFullName}</Mono></p> : null}</Td>
                    <Td className="text-xs text-muted">{timeAgo(f.advisory.publishedAt)}</Td>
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
