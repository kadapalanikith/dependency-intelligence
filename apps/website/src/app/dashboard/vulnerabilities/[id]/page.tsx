'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Badge, DetailSkeleton, EmptyState, ErrorState, Mono, PageHeader, Panel, SeverityBadge, Stat, Table, Td, Th, Tr, fmtDate } from '@/components/ui';
import { SeverityGlyph } from '@/components/glyphs';
import { RouteMap } from '@/components/route-map';
import { api, useOrg } from '@/lib/session';

export default function AdvisoryDetail() {
  const { id } = useParams<{ id: string }>();
  const { orgId } = useOrg();
  const q = useQuery({ queryKey: ['advisory', orgId, id], queryFn: () => api.vulnerabilities.advisory(orgId, id) });
  if (q.isError && !q.data)
    return (
      <>
        <PageHeader title="Advisory" parent={{ href: '/dashboard/vulnerabilities', label: 'Vulnerabilities' }} />
        <ErrorState error={q.error} retry={() => q.refetch()} />
      </>
    );
  if (!q.data) return <DetailSkeleton />;
  const { advisory: a, impact } = q.data;
  const safeRefs = a.references.filter((r) => /^https?:\/\//.test(r.url));

  return (
    <>
      <PageHeader
        title={a.sourceId}
        mono
        parent={{ href: '/dashboard/vulnerabilities', label: 'Vulnerabilities' }}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <SeverityBadge severity={a.severity} />
            {a.malicious ? <Badge className="bg-down-bg text-down">malicious package</Badge> : null}
            {a.withdrawnAt ? <Badge className="bg-surface text-muted">withdrawn</Badge> : null}
            <span>{a.summary}</span>
          </span>
        }
      >
        <div className="mt-5 grid grid-cols-2 gap-x-6 border-t border-line pt-3 sm:grid-cols-4">
          <Stat label="Projects affected" value={impact.projects.length} />
          <Stat label="Repositories" value={new Set(impact.projects.flatMap((p) => p.repositories)).size} />
          <Stat label="Installed versions" value={new Set(impact.projects.flatMap((p) => p.installedVersions)).size} />
          <Stat label="CVSS score" value={a.cvssScore?.toFixed(1) ?? 'None'} />
        </div>
      </PageHeader>
      <div className="grid gap-6 lg:grid-cols-3">
        <Panel title={`Impact in your organization (${impact.projects.length} project${impact.projects.length === 1 ? '' : 's'})`} className="lg:col-span-2" flush>
          {!impact.projects.length ? (
            <EmptyState tone="clear" title="Not affecting any current dependency" description="Either no project uses an affected version, or the finding was resolved by an upgrade." />
          ) : (
            <>
            <div className="px-4 pb-5 pt-2">
              <RouteMap origin={{ id: a.id, label: a.sourceId, mono: true, sub: impact.subject.label === a.sourceId ? undefined : impact.subject.label, icon: <SeverityGlyph severity={a.severity} className="text-accent" /> }} stops={impact.projects.map((p) => ({ id: p.id, label: p.name, href: `/dashboard/projects/${p.id}`, sub: p.installedVersions.join(', '), mono: true }))} empty="" />
            </div>
            <Table stack>
              <thead className="border-t border-line"><tr><Th>Project</Th><Th>Repositories</Th><Th>Installed versions</Th></tr></thead>
              <tbody>
                {impact.projects.map((p) => (
                  <Tr key={p.id}>
                    <Td><Link className="font-medium hover:underline" href={`/dashboard/projects/${p.id}`}>{p.name}</Link></Td>
                    <Td label="Repositories">{p.repositories.length ? <div>{p.repositories.map((r) => <Mono key={r} className="block">{r}</Mono>)}</div> : <span className="text-xs text-subtle">manual registration</span>}</Td>
                    <Td label="Installed"><Mono>{p.installedVersions.join(', ')}</Mono></Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
            </>
          )}
        </Panel>
        <Panel title="Advisory record">
          <dl className="grid grid-cols-[100px_1fr] gap-y-1.5 text-[13px]">
            <dt className="text-muted">Source</dt><dd>{a.source === 'GHSA' ? 'GitHub Advisory Database (via OSV)' : 'OSV'}</dd>
            <dt className="text-muted">Aliases</dt><dd><Mono>{a.aliases.join(', ') || '—'}</Mono></dd>
            <dt className="text-muted">CVSS</dt><dd>{a.cvssScore !== null ? `${a.cvssScore.toFixed(1)}` : '—'}{a.cvssVector ? <Mono className="block break-all text-xs text-muted">{a.cvssVector}</Mono> : null}</dd>
            <dt className="text-muted">Published</dt><dd>{fmtDate(a.publishedAt)}</dd>
            <dt className="text-muted">Modified</dt><dd>{fmtDate(a.modifiedAt)}</dd>
            <dt className="text-muted">Ingested</dt><dd>{fmtDate(a.ingestedAt)}</dd>
          </dl>
        </Panel>
        {a.details ? (
          <Panel title="Details" className="lg:col-span-2">
            <p className="max-w-[75ch] whitespace-pre-wrap text-sm leading-relaxed text-muted [overflow-wrap:anywhere]">{a.details}</p>
          </Panel>
        ) : null}
        {safeRefs.length ? (
          <Panel title="References">
            <ul className="space-y-1.5 text-[13px]">
              {safeRefs.slice(0, 20).map((r, i) => (
                <li key={i} className="truncate">
                  <span className="mr-2 text-xs text-subtle">{r.type.toLowerCase()}</span>
                  <a href={r.url} target="_blank" rel="noreferrer noopener" className="text-accent hover:underline">{r.url.replace(/^https?:\/\//, '')}</a>
                </li>
              ))}
            </ul>
          </Panel>
        ) : null}
      </div>
    </>
  );
}
