'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { Badge, Button, DetailSkeleton, EmptyState, ErrorState, FormError, Input, Mono, PageHeader, Panel, SeverityBadge, Table, Td, Th, Tr, fmtDate, useConfirm } from '@/components/ui';
import { RouteMap } from '@/components/route-map';
import { VersionGap } from '@/components/version-gap';
import { api, canWrite, errorMessage, useOrg } from '@/lib/session';

export default function DependencyDetail() {
  const { id } = useParams<{ id: string }>();
  const { orgId, org } = useOrg();
  const qc = useQueryClient();
  const router = useRouter();
  const confirm = useConfirm();
  const q = useQuery({ queryKey: ['dependency', orgId, id], queryFn: () => api.dependencies.get(orgId, id) });
  const [version, setVersion] = useState('');
  const [error, setError] = useState<string | null>(null);
  const update = useMutation({
    mutationFn: () => api.dependencies.update(orgId, id, { installedVersion: version.trim() || null }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['dependency', orgId, id] }),
    onError: (e) => setError(errorMessage(e)),
  });
  const remove = useMutation({
    mutationFn: () => api.dependencies.remove(orgId, id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['dependencies', orgId] });
      router.replace('/dashboard/dependencies');
    },
    onError: (e) => setError(errorMessage(e)),
  });

  if (q.isError && !q.data)
    return (
      <>
        <PageHeader title="Dependency" parent={{ href: '/dashboard/dependencies', label: 'Dependencies' }} />
        <ErrorState error={q.error} retry={() => q.refetch()} />
      </>
    );
  if (!q.data) return <DetailSkeleton />;
  const d = q.data;
  const manual = d.source === 'MANUAL' && canWrite(org?.role);

  return (
    <>
      <PageHeader
        title={d.name}
        mono
        parent={{ href: '/dashboard/dependencies', label: 'Dependencies' }}
        description={
          <span className="flex flex-wrap items-center gap-1.5">
            <Badge className="bg-surface text-muted">{d.ecosystem}</Badge>
            <Mono>{d.installedVersion ?? 'unpinned'}</Mono> in <Link className="text-fg underline underline-offset-2" href={`/dashboard/projects/${d.projectId}`}>{d.projectName}</Link>
            {d.deprecated ? <Badge className="bg-warn-bg text-warn">deprecated</Badge> : null}
          </span>
        }
        actions={manual ? <Button variant="secondary" size="sm" onClick={async () => (await confirm({ title: `Remove ${d.name}?`, description: 'It will no longer be matched against advisories for this project.', action: 'Remove dependency' })) && remove.mutate()}>Remove</Button> : null}
      />
      <div className="grid gap-6 lg:grid-cols-3">
        <Panel title="Provenance">
          <dl className="grid grid-cols-[110px_1fr] gap-y-1.5 text-[13px]">
            <dt className="text-muted">Source</dt><dd>{d.source === 'SCAN' ? 'Repository scan' : 'Registered manually'}</dd>
            {d.repositoryFullName ? (<><dt className="text-muted">Repository</dt><dd><Mono>{d.repositoryFullName}</Mono></dd></>) : null}
            {d.manifestPath ? (<><dt className="text-muted">File</dt><dd><Mono>{d.manifestPath}</Mono></dd></>) : null}
            {d.scanId ? (<><dt className="text-muted">Scan</dt><dd><Mono className="text-subtle">{d.scanId}</Mono></dd></>) : null}
            <dt className="text-muted">Constraint</dt><dd><Mono>{d.declaredConstraint ?? '—'}</Mono></dd>
            <dt className="text-muted">Relationship</dt><dd>{d.direct === null ? 'Not determinable' : d.direct ? 'Direct' : 'Transitive'}</dd>
            <dt className="text-muted">Latest</dt><dd><Mono>{d.latestVersion ?? 'unknown'}</Mono><VersionGap installed={d.installedVersion} latest={d.latestVersion} /></dd>
          </dl>
          {manual ? (
            <form className="mt-4 space-y-2 border-t border-line pt-4" onSubmit={(e) => { e.preventDefault(); setError(null); update.mutate(); }}>
              <FormError message={error} />
              <label htmlFor="ver" className="text-[13px] font-medium">Update installed version</label>
              <div className="flex gap-2">
                <Input id="ver" className="font-mono" placeholder={d.installedVersion ?? ''} value={version} onChange={(e) => setVersion(e.target.value)} />
                <Button type="submit" variant="secondary" disabled={update.isPending}>Save</Button>
              </div>
            </form>
          ) : d.source === 'SCAN' ? (
            <p className="mt-4 border-t border-line pt-3 text-xs text-muted">Scanned dependencies update automatically when the repository is re-scanned.</p>
          ) : null}
        </Panel>
        <Panel title={d.findings.length ? `${d.findings.length} known ${d.findings.length === 1 ? 'vulnerability' : 'vulnerabilities'}` : 'Known vulnerabilities'} className="lg:col-span-2" flush>
          {!d.installedVersion ? (
            <EmptyState title="Version unknown" description="Matching needs an exact installed version. Add a lockfile to the repository or set the version manually." />
          ) : !d.findings.length ? (
            <EmptyState tone="clear" title="No known vulnerabilities" description="No advisory in OSV or the GitHub Advisory Database affects this version as of the last sync." />
          ) : (
            <Table stack>
              <thead><tr><Th>Advisory</Th><Th>Severity</Th><Th>Affected</Th><Th>Fixed in</Th><Th>Published</Th></tr></thead>
              <tbody>
                {d.findings.map((f) => (
                  <Tr key={f.advisory.id}>
                    <Td><div>
                      <Link className="hover:underline" href={`/dashboard/vulnerabilities/${f.advisory.id}`}><Mono className="font-medium">{f.advisory.sourceId}</Mono></Link>
                      {f.advisory.malicious ? <Badge className="ml-1.5 bg-down-bg text-down">malicious</Badge> : null}
                      <p className="line-clamp-1 text-xs text-muted">{f.advisory.summary}</p>
                    </div></Td>
                    <Td label="Severity"><SeverityBadge severity={f.advisory.severity} /></Td>
                    <Td label="Affected"><Mono className="text-xs">{f.affectedRanges.join(', ') || '—'}</Mono></Td>
                    <Td label="Fixed in"><Mono className="text-xs font-semibold">{f.patchedVersions.join(', ') || 'no fix'}</Mono></Td>
                    <Td label="Published" className="text-xs text-muted">{fmtDate(f.advisory.publishedAt)}</Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          )}
        </Panel>
        <Panel title="Where this package reaches" note="Every project in this organization that uses it." className="lg:col-span-3">
          <RouteMap
            origin={{ id: d.id, label: d.name, mono: true, sub: d.ecosystem }}
            stops={[{ id: d.projectId, label: d.projectName, href: `/dashboard/projects/${d.projectId}`, sub: d.installedVersion ?? 'unpinned', mono: true }, ...d.otherProjects.map((o, i) => ({ id: `${o.id}-${i}`, label: o.name, href: `/dashboard/projects/${o.id}`, sub: o.version ?? 'unpinned', mono: true }))]}
            empty=""
          />
        </Panel>
      </div>
    </>
  );
}
