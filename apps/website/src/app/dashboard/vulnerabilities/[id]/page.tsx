'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Badge, EmptyState, ErrorState, Mono, PageHeader, Panel, SeverityBadge, Skeleton, Table, Td, Th, fmtDate } from '@/components/ui';
import { api, useOrg } from '@/lib/session';

export default function AdvisoryDetail() {
  const { id } = useParams<{ id: string }>();
  const { orgId } = useOrg();
  const q = useQuery({ queryKey: ['advisory', orgId, id], queryFn: () => api.vulnerabilities.advisory(orgId, id) });
  if (q.isError) return <ErrorState error={q.error} retry={() => q.refetch()} />;
  if (!q.data) return <Skeleton className="h-48" />;
  const { advisory: a, impact } = q.data;
  const safeRefs = a.references.filter((r) => /^https?:\/\//.test(r.url));

  return (
    <>
      <PageHeader
        title={a.sourceId}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <SeverityBadge severity={a.severity} />
            {a.malicious ? <Badge className="bg-down-bg text-down">malicious package</Badge> : null}
            {a.withdrawnAt ? <Badge className="bg-sunken text-muted">withdrawn</Badge> : null}
            <span>{a.summary}</span>
          </span>
        }
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title={`Impact in your organization (${impact.projects.length} project${impact.projects.length === 1 ? '' : 's'})`} className="lg:col-span-2" flush>
          {!impact.projects.length ? (
            <EmptyState title="Not affecting any current dependency" description="Either no project uses an affected version, or the finding was resolved by an upgrade." />
          ) : (
            <Table>
              <thead><tr><Th>Project</Th><Th>Repositories</Th><Th>Installed versions</Th></tr></thead>
              <tbody>
                {impact.projects.map((p) => (
                  <tr key={p.id}>
                    <Td><Link className="font-medium hover:underline" href={`/dashboard/projects/${p.id}`}>{p.name}</Link></Td>
                    <Td>{p.repositories.length ? p.repositories.map((r) => <Mono key={r} className="block">{r}</Mono>) : <span className="text-xs text-subtle">manual registration</span>}</Td>
                    <Td><Mono>{p.installedVersions.join(', ')}</Mono></Td>
                  </tr>
                ))}
              </tbody>
            </Table>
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
            <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-muted">{a.details}</p>
          </Panel>
        ) : null}
        {safeRefs.length ? (
          <Panel title="References">
            <ul className="space-y-1.5 text-[13px]">
              {safeRefs.slice(0, 20).map((r, i) => (
                <li key={i} className="truncate">
                  <span className="mr-1.5 text-[11px] uppercase text-subtle">{r.type.toLowerCase()}</span>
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
