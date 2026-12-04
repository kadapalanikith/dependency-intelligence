'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { Button, Dialog, EmptyState, ErrorState, Field, FormError, Input, PageHeader, Panel, Table, TableSkeleton, Td, Textarea, Th, Tr } from '@/components/ui';
import { api, canWrite, errorMessage, useOrg } from '@/lib/session';

export default function Projects() {
  const { orgId, org } = useOrg();
  const [open, setOpen] = useState(false);
  const q = useQuery({ queryKey: ['projects', orgId], queryFn: () => api.projects.list(orgId) });
  const writable = canWrite(org?.role);

  return (
    <>
      <PageHeader
        title="Projects"
        description="Projects group the repositories, packages and services that make up one application."
        actions={writable ? <Button onClick={() => setOpen(true)}><Plus className="h-4 w-4" />New project</Button> : null}
      />
      <Panel flush>
        {q.isLoading ? (
          <TableSkeleton cols={5} />
        ) : q.isError ? (
          <ErrorState error={q.error} retry={() => q.refetch()} />
        ) : !q.data?.length ? (
          <EmptyState title="No projects yet" description="Create your first project, then connect a GitHub repository or register dependencies manually." action={writable ? <Button onClick={() => setOpen(true)}>Create project</Button> : null} />
        ) : (
          <Table stack>
            <thead>
              <tr>
                <Th>Project</Th>
                <Th className="text-right">Repositories</Th>
                <Th className="text-right">Dependencies</Th>
                <Th className="text-right">Services</Th>
                <Th className="text-right">Open incidents</Th>
              </tr>
            </thead>
            <tbody>
              {q.data.map((p) => (
                <Tr key={p.id}>
                  <Td>
                    <div><Link href={`/dashboard/projects/${p.id}`} className="text-sm font-semibold hover:underline">{p.name}</Link>
                    {p.description ? <p className="text-xs text-muted">{p.description}</p> : null}</div>
                  </Td>
                  <Td label="Repositories" className="tabular text-right">{p.counts.repositories}</Td>
                  <Td label="Dependencies" className="tabular text-right">{p.counts.dependencies}</Td>
                  <Td label="Services" className="tabular text-right">{p.counts.services}</Td>
                  <Td label="Open incidents" className={`tabular text-right ${p.counts.openIncidents ? 'font-semibold text-down' : ''}`}>{p.counts.openIncidents}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Panel>
      <CreateProject open={open} onOpenChange={setOpen} />
    </>
  );
}

function CreateProject({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { orgId } = useOrg();
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const m = useMutation({
    mutationFn: (b: { name: string; description?: string }) => api.projects.create(orgId, b),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['projects', orgId] });
      onOpenChange(false);
    },
    onError: (e) => setError(errorMessage(e)),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="New project">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          setError(null);
          m.mutate({ name: String(f.get('name')), description: String(f.get('description') || '') || undefined });
        }}
      >
        <FormError message={error} />
        <Field label="Name" htmlFor="p-name">
          <Input id="p-name" name="name" required minLength={2} maxLength={80} autoFocus />
        </Field>
        <Field label="Description" htmlFor="p-desc">
          <Textarea id="p-desc" name="description" maxLength={500} rows={3} />
        </Field>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button type="submit" disabled={m.isPending}>{m.isPending ? 'Creating…' : 'Create project'}</Button>
        </div>
      </form>
    </Dialog>
  );
}
