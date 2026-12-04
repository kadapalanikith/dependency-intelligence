'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { Suspense, useEffect, useState } from 'react';
import type { Ecosystem } from '@di/shared-types';
import { Badge, Button, Dialog, EmptyState, ErrorState, Field, FilterBar, FormError, Input, Mono, PageHeader, Pagination, Panel, SearchInput, Select, SeverityBadge, Table, TableSkeleton, Td, Th, Tr, timeAgo, useDensity } from '@/components/ui';
import { VersionGap } from '@/components/version-gap';
import { api, canWrite, errorMessage, useOrg } from '@/lib/session';
import { useUrlState } from '@/lib/use-url-state';

const DEFAULTS = { q: '', projectId: '', ecosystem: '', vulnerable: '', direct: '', source: '', sort: 'name', order: 'asc', page: '1' };

export default function DependenciesPage() {
  return (
    <Suspense>
      <Dependencies />
    </Suspense>
  );
}

function Dependencies() {
  const { orgId, org } = useOrg();
  const [s, set] = useUrlState(DEFAULTS);
  const [search, setSearch] = useState(s.q);
  const { dense, control } = useDensity();
  const filtered = (Object.keys(DEFAULTS) as (keyof typeof DEFAULTS)[]).some((k) => !['sort', 'order', 'page'].includes(k) && s[k] !== DEFAULTS[k]);
  const clear = () => {
    setSearch('');
    set({ ...DEFAULTS, sort: s.sort, order: s.order });
  };
  const [adding, setAdding] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => search !== s.q && set({ q: search }), 300);
    return () => clearTimeout(t);
  }, [search, s.q, set]);

  const projects = useQuery({ queryKey: ['projects', orgId], queryFn: () => api.projects.list(orgId) });
  const q = useQuery({
    queryKey: ['dependencies', orgId, s],
    queryFn: () => api.dependencies.list(orgId, { ...s, pageSize: 50 }),
    placeholderData: keepPreviousData,
  });
  const sortBy = (key: string) => set({ sort: key, order: s.sort === key && s.order === 'asc' ? 'desc' : 'asc' }, false);
  const sorted = (key: string) => (s.sort === key ? (s.order as 'asc' | 'desc') : false);

  return (
    <>
      <PageHeader
        title="Dependencies"
        description="Every package version found by repository scans or registered manually, with its source file and scan provenance."
        actions={canWrite(org?.role) ? <Button onClick={() => setAdding(true)}><Plus className="h-4 w-4" />Register dependency</Button> : null}
      />
      <FilterBar active={filtered} onClear={clear} trailing={control}>
        <SearchInput aria-label="Search packages" placeholder="Search packages" value={search} onChange={(e) => setSearch(e.target.value)} className="w-48" />
        <Select aria-label="Project" value={s.projectId} onChange={(e) => set({ projectId: e.target.value })} className="w-36">
          <option value="">All projects</option>
          {(projects.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </Select>
        <Select aria-label="Ecosystem" value={s.ecosystem} onChange={(e) => set({ ecosystem: e.target.value })} className="w-40">
          <option value="">All ecosystems</option>
          <option value="npm">npm</option>
          <option value="PyPI">PyPI</option>
        </Select>
        <Select aria-label="Vulnerability filter" value={s.vulnerable} onChange={(e) => set({ vulnerable: e.target.value })} className="w-36">
          <option value="">Any status</option>
          <option value="true">Vulnerable</option>
          <option value="false">No known vulns</option>
        </Select>
        <Select aria-label="Direct or transitive" value={s.direct} onChange={(e) => set({ direct: e.target.value })} className="w-44">
          <option value="">Direct & transitive</option>
          <option value="true">Direct</option>
          <option value="false">Transitive</option>
        </Select>
        <Select aria-label="Source" value={s.source} onChange={(e) => set({ source: e.target.value })} className="w-32">
          <option value="">Any source</option>
          <option value="SCAN">Scanned</option>
          <option value="MANUAL">Manual</option>
        </Select>
      </FilterBar>
      <Panel flush>
        {q.isLoading ? (
          <TableSkeleton cols={7} />
        ) : q.isError ? (
          <ErrorState error={q.error} retry={() => q.refetch()} />
        ) : !q.data?.items.length ? (
          <EmptyState title={filtered ? 'No dependencies match these filters' : 'No dependencies yet'} description={filtered ? 'Remove a filter to widen the search.' : 'Link a GitHub repository to a project to scan it, or register a dependency manually.'} action={filtered ? <Button variant="secondary" onClick={clear}>Show all dependencies</Button> : null} />
        ) : (
          <>
            <Table stack dense={dense}>
              <thead>
                <tr>
                  <Th onClick={() => sortBy('name')} sorted={sorted('name')}>Package</Th>
                  <Th onClick={() => sortBy('version')} sorted={sorted('version')}>Installed</Th>
                  <Th>Latest</Th>
                  <Th className="sm:max-lg:hidden">Constraint</Th>
                  <Th onClick={() => sortBy('project')} sorted={sorted('project')}>Project</Th>
                  <Th className="sm:max-lg:hidden">Source</Th>
                  <Th onClick={() => sortBy('vulnerabilities')} sorted={sorted('vulnerabilities')}>Vulnerabilities</Th>
                  <Th onClick={() => sortBy('updatedAt')} sorted={sorted('updatedAt')} className="sm:max-lg:hidden">Seen</Th>
                </tr>
              </thead>
              <tbody className={q.isPlaceholderData ? 'opacity-60' : ''}>
                {q.data.items.map((d) => (
                  <Tr key={d.id}>
                    <Td><div>
                      <Link href={`/dashboard/dependencies/${d.id}`} className="hover:underline"><Mono className="text-[13.5px] font-semibold">{d.name}</Mono></Link>
                      <div className="mt-1 flex flex-wrap gap-1">
                        <Badge className="bg-sunken text-muted">{d.ecosystem}</Badge>
                        {d.direct === false ? <Badge className="bg-sunken text-muted">transitive</Badge> : null}
                        {d.deprecated ? <Badge className="bg-warn-bg text-warn">deprecated</Badge> : null}
                      </div></div>
                    </Td>
                    <Td label="Installed"><Mono>{d.installedVersion ?? <span className="text-subtle" title="The manifest declares a range; no lockfile pins the installed version">unpinned</span>}</Mono></Td>
                    <Td label="Latest"><div><Mono className="text-muted">{d.latestVersion ?? '—'}</Mono><VersionGap installed={d.installedVersion} latest={d.latestVersion} /></div></Td>
                    <Td label="Constraint" className="sm:max-lg:hidden"><Mono className="text-muted">{d.declaredConstraint ?? '—'}</Mono></Td>
                    <Td label="Project" className="whitespace-nowrap">{d.projectName}</Td>
                    <Td label="Source" className="sm:max-lg:hidden max-w-64 text-xs text-muted">
                      {d.source === 'MANUAL' ? 'manual' : <span title={d.manifestPath ?? undefined}><Mono className="text-xs">{d.repositoryFullName}</Mono><br /><Mono className="text-xs text-subtle">{d.manifestPath}</Mono></span>}
                    </Td>
                    <Td label="Findings">{d.vulnerabilityCount ? <span className="inline-flex items-center gap-1.5"><SeverityBadge severity={d.maxSeverity ?? 'UNRATED'} /><span className="tabular text-xs">{d.vulnerabilityCount}</span></span> : <span className="text-xs text-subtle">none known</span>}</Td>
                    <Td label="Seen" className="sm:max-lg:hidden whitespace-nowrap text-xs text-muted">{timeAgo(d.updatedAt)}</Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
            <Pagination page={q.data.page} pageSize={q.data.pageSize} total={q.data.total} onPage={(p) => set({ page: String(p) }, false)} />
          </>
        )}
      </Panel>
      <AddDependency open={adding} onOpenChange={setAdding} projects={projects.data ?? []} />
    </>
  );
}

function AddDependency({ open, onOpenChange, projects }: { open: boolean; onOpenChange: (o: boolean) => void; projects: { id: string; name: string }[] }) {
  const { orgId } = useOrg();
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const m = useMutation({
    mutationFn: (b: { projectId: string; ecosystem: Ecosystem; name: string; installedVersion?: string; declaredConstraint?: string }) => api.dependencies.create(orgId, b),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['dependencies', orgId] });
      onOpenChange(false);
    },
    onError: (e) => setError(errorMessage(e)),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Register a dependency" description="For packages not discovered by a repository scan. Vulnerability matching requires an exact installed version.">
      {!projects.length ? (
        <p className="text-[13px] text-muted">Create a project first.</p>
      ) : (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            setError(null);
            const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
            m.mutate({ projectId: f.projectId!, ecosystem: f.ecosystem as Ecosystem, name: f.name!.trim(), installedVersion: f.installedVersion?.trim() || undefined, declaredConstraint: f.declaredConstraint?.trim() || undefined });
          }}
        >
          <FormError message={error} />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Project" htmlFor="d-proj">
              <Select id="d-proj" name="projectId">{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>
            </Field>
            <Field label="Ecosystem" htmlFor="d-eco">
              <Select id="d-eco" name="ecosystem"><option value="npm">npm</option><option value="PyPI">PyPI</option></Select>
            </Field>
          </div>
          <Field label="Package name" htmlFor="d-name"><Input id="d-name" name="name" required placeholder="lodash" className="font-mono" /></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Installed version" htmlFor="d-ver"><Input id="d-ver" name="installedVersion" placeholder="4.17.21" className="font-mono" /></Field>
            <Field label="Constraint (optional)" htmlFor="d-con"><Input id="d-con" name="declaredConstraint" placeholder="^4.17.0" className="font-mono" /></Field>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={m.isPending}>{m.isPending ? 'Saving…' : 'Register'}</Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
