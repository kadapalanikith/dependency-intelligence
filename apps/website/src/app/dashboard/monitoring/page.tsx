'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Activity, Plus, RefreshCw } from 'lucide-react';
import { Suspense, useState } from 'react';
import { ENVIRONMENTS, SERVICE_CATEGORIES, type ServiceDto } from '@di/shared-types';
import { LatencyChart } from '@/components/charts';
import { Badge, Button, cn, Dialog, EmptyState, ErrorState, Field, FormError, Input, Mono, PageHeader, Panel, Select, Skeleton, Stat, StatusBadge, StatusDot, Table, TableSkeleton, Td, Th, fmtDate, timeAgo } from '@/components/ui';
import { api, canWrite, errorMessage, useOrg } from '@/lib/session';
import { useUrlState } from '@/lib/use-url-state';

export default function MonitoringPage() {
  return (
    <Suspense>
      <Monitoring />
    </Suspense>
  );
}

function Monitoring() {
  const { orgId, org } = useOrg();
  const [s, set] = useUrlState({ service: '' });
  const [adding, setAdding] = useState(false);
  const q = useQuery({ queryKey: ['services', orgId], queryFn: () => api.services.list(orgId), refetchInterval: 30_000 });
  const selected = q.data?.find((x) => x.id === s.service) ?? null;

  return (
    <>
      <PageHeader
        title="Monitoring"
        description="Registered external services and our own observations of them. Checks are GET/HEAD only and cannot reach private networks."
        actions={canWrite(org?.role) ? <Button onClick={() => setAdding(true)}><Plus className="h-4 w-4" />Register service</Button> : null}
      />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <Panel flush>
          {q.isLoading ? (
            <TableSkeleton cols={4} />
          ) : q.isError ? (
            <ErrorState error={q.error} retry={() => q.refetch()} />
          ) : !q.data?.length ? (
            <EmptyState icon={Activity} title="No services registered" description="Register the APIs, databases and providers your projects depend on. Nothing is inferred from source code." />
          ) : (
            <Table>
              <thead><tr><Th>Service</Th><Th>Status</Th><Th>Last check</Th></tr></thead>
              <tbody>
                {q.data.map((x) => (
                  <tr key={x.id} onClick={() => set({ service: x.id })} className={cn('cursor-pointer hover:bg-sunken/60', x.id === s.service && 'bg-accent-soft/50')}>
                    <Td>
                      <button className="text-left font-medium" onClick={() => set({ service: x.id })}>{x.name}</button>
                      <p className="text-xs text-muted">{x.projectName} · {x.category.toLowerCase()} · {x.environment.toLowerCase()}</p>
                    </Td>
                    <Td>{x.monitoringEnabled ? <StatusBadge status={x.status} title={x.statusReason ?? undefined} /> : <Badge className="bg-sunken text-subtle">not monitored</Badge>}</Td>
                    <Td className="text-xs text-muted">{timeAgo(x.lastCheckedAt)}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Panel>
        {selected ? <ServiceDetail service={selected} /> : q.data?.length ? <Panel><p className="text-[13px] text-muted">Select a service to see its observations.</p></Panel> : null}
      </div>
      <ServiceDialog open={adding} onOpenChange={setAdding} />
    </>
  );
}

function ServiceDetail({ service: s }: { service: ServiceDto }) {
  const { orgId, org } = useOrg();
  const qc = useQueryClient();
  const [hours, setHours] = useState(24);
  const [editing, setEditing] = useState(false);
  const metrics = useQuery({ queryKey: ['metrics', orgId, s.id, hours], queryFn: () => api.services.metrics(orgId, s.id, hours), refetchInterval: 60_000 });
  const checks = useQuery({ queryKey: ['checks', orgId, s.id], queryFn: () => api.services.checks(orgId, s.id, { limit: 20 }), refetchInterval: 30_000 });
  const checkNow = useMutation({
    mutationFn: () => api.services.checkNow(orgId, s.id),
    onSuccess: () => setTimeout(() => void qc.invalidateQueries({ queryKey: ['checks', orgId, s.id] }), 3000),
  });
  const remove = useMutation({ mutationFn: () => api.services.remove(orgId, s.id), onSuccess: () => qc.invalidateQueries({ queryKey: ['services', orgId] }) });
  const m = metrics.data;
  const writable = canWrite(org?.role);

  return (
    <div className="space-y-4">
      <Panel
        title={<span className="flex items-center gap-2"><StatusDot status={s.status} />{s.name}</span>}
        actions={
          writable ? (
            <div className="flex gap-1">
              {s.monitoringEnabled ? <Button variant="ghost" size="sm" disabled={checkNow.isPending} onClick={() => checkNow.mutate()}><RefreshCw className="h-3.5 w-3.5" />Check now</Button> : null}
              <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>Edit</Button>
              <Button variant="ghost" size="sm" onClick={() => confirm(`Delete ${s.name} and its history?`) && remove.mutate()}>Delete</Button>
            </div>
          ) : null
        }
      >
        <p className="text-[13px]">{s.statusReason ?? 'No observations yet.'}</p>
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-muted sm:grid-cols-3">
          <div><dt className="inline">Endpoint </dt><dd className="inline"><Mono className="break-all text-fg">{s.endpoint ?? '—'}</Mono></dd></div>
          <div><dt className="inline">Method </dt><dd className="inline text-fg">{s.checkMethod}</dd></div>
          <div><dt className="inline">Every </dt><dd className="inline text-fg">{s.intervalSeconds / 60} min · timeout {s.timeoutMs / 1000}s</dd></div>
          <div><dt className="inline">Expected </dt><dd className="inline text-fg">{s.expectedStatusMin}–{s.expectedStatusMax}</dd></div>
          <div><dt className="inline">Degraded above </dt><dd className="inline text-fg">{s.degradedLatencyMs} ms</dd></div>
          <div><dt className="inline">Provider </dt><dd className="inline text-fg">{s.providerSlug ?? 'none'}</dd></div>
        </dl>
      </Panel>
      <Panel
        title="Observations"
        actions={
          <Select aria-label="Window" value={hours} onChange={(e) => setHours(Number(e.target.value))} className="h-7 w-28 text-xs">
            <option value={24}>24 hours</option>
            <option value={168}>7 days</option>
            <option value={720}>30 days</option>
          </Select>
        }
        flush
      >
        {!m ? (
          <div className="p-4"><Skeleton className="h-40" /></div>
        ) : m.sampleCount === 0 ? (
          <EmptyState title="No observations in this window" description={s.monitoringEnabled ? 'The first check runs within a minute of registration.' : 'Monitoring is disabled for this service.'} />
        ) : (
          <>
            <div className="grid grid-cols-3 border-b border-line sm:grid-cols-6">
              <Stat label="Uptime" value={`${m.uptimePercent}%`} tone={m.uptimePercent! < 99 ? 'warn' : 'ok'} />
              <Stat label="Failure rate" value={`${m.failureRatePercent}%`} />
              <Stat label="Avg" value={m.avgLatencyMs !== null ? `${m.avgLatencyMs}ms` : '—'} />
              <Stat label="p50" value={m.p50LatencyMs !== null ? `${m.p50LatencyMs}ms` : '—'} />
              <Stat label="p95" value={m.p95LatencyMs !== null ? `${m.p95LatencyMs}ms` : '—'} hint={m.p95LatencyMs === null ? 'needs 20 samples' : undefined} />
              <Stat label="p99" value={m.p99LatencyMs !== null ? `${m.p99LatencyMs}ms` : '—'} hint={m.p99LatencyMs === null ? 'needs 100 samples' : undefined} />
            </div>
            <div className="p-4">
              <LatencyChart data={m.series} />
              <p className="mt-1 text-xs text-subtle">{m.sampleCount} checks in window. Blocked-by-policy checks are excluded.</p>
            </div>
          </>
        )}
      </Panel>
      <Panel title="Recent checks" flush>
        {!checks.data?.length ? (
          <p className="px-4 py-3 text-[13px] text-muted">No checks yet.</p>
        ) : (
          <Table>
            <thead><tr><Th>Time</Th><Th>Outcome</Th><Th>HTTP</Th><Th>Latency</Th><Th>Error</Th></tr></thead>
            <tbody>
              {checks.data.map((c) => (
                <tr key={c.id}>
                  <Td className="text-xs text-muted">{fmtDate(c.checkedAt)}</Td>
                  <Td><Badge className={c.outcome === 'SUCCESS' ? 'bg-ok-bg text-ok' : c.outcome === 'BLOCKED' ? 'bg-unknown-bg text-unknown' : 'bg-down-bg text-down'}>{c.outcome.replace('_', ' ').toLowerCase()}</Badge></Td>
                  <Td><Mono>{c.httpStatus ?? '—'}</Mono></Td>
                  <Td className="tabular text-xs">{c.latencyMs !== null ? `${c.latencyMs} ms` : '—'}</Td>
                  <Td className="max-w-64 truncate text-xs text-muted" title={c.error ?? undefined}>{c.error ?? ''}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Panel>
      <ServiceDialog open={editing} onOpenChange={setEditing} service={s} />
    </div>
  );
}

function ServiceDialog({ open, onOpenChange, service }: { open: boolean; onOpenChange: (o: boolean) => void; service?: ServiceDto }) {
  const { orgId } = useOrg();
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const projects = useQuery({ queryKey: ['projects', orgId], queryFn: () => api.projects.list(orgId), enabled: open });
  const providers = useQuery({ queryKey: ['providers'], queryFn: () => api.services.providers(), enabled: open });
  const m = useMutation({
    mutationFn: (b: Record<string, unknown>) => (service ? api.services.update(orgId, service.id, b as never) : api.services.create(orgId, b as never)),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['services', orgId] });
      onOpenChange(false);
    },
    onError: (e) => setError(errorMessage(e)),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={service ? `Edit ${service.name}` : 'Register a service'} description="Endpoints must be public http(s) URLs on ports 80/443. Private, loopback and cloud-metadata addresses are refused.">
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
          const body: Record<string, unknown> = {
            name: f.name,
            category: f.category,
            environment: f.environment,
            endpoint: f.endpoint?.trim() || (service ? null : undefined),
            documentationUrl: f.documentationUrl?.trim() || (service ? null : undefined),
            providerSlug: f.providerSlug || (service ? null : undefined),
            monitoringEnabled: f.monitoringEnabled === 'on',
            checkMethod: f.checkMethod,
            intervalSeconds: Number(f.intervalMinutes) * 60,
            timeoutMs: Number(f.timeoutSeconds) * 1000,
            expectedStatusMin: Number(f.expectedStatusMin),
            expectedStatusMax: Number(f.expectedStatusMax),
            degradedLatencyMs: Number(f.degradedLatencyMs),
          };
          if (!service) body.projectId = f.projectId;
          m.mutate(body);
        }}
      >
        <FormError message={error} />
        <div className="grid grid-cols-2 gap-3">
          <Field label="Name" htmlFor="s-name"><Input id="s-name" name="name" required defaultValue={service?.name} placeholder="Stripe API" /></Field>
          {service ? (
            <Field label="Project" htmlFor="s-proj"><Input id="s-proj" disabled value={service.projectName} /></Field>
          ) : (
            <Field label="Project" htmlFor="s-proj">
              <Select id="s-proj" name="projectId" required>{(projects.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>
            </Field>
          )}
          <Field label="Category" htmlFor="s-cat">
            <Select id="s-cat" name="category" defaultValue={service?.category ?? 'API'}>{SERVICE_CATEGORIES.map((c) => <option key={c} value={c}>{c.charAt(0) + c.slice(1).toLowerCase()}</option>)}</Select>
          </Field>
          <Field label="Environment" htmlFor="s-env">
            <Select id="s-env" name="environment" defaultValue={service?.environment ?? 'PRODUCTION'}>{ENVIRONMENTS.map((c) => <option key={c} value={c}>{c.charAt(0) + c.slice(1).toLowerCase()}</option>)}</Select>
          </Field>
        </div>
        <Field label="Health endpoint" htmlFor="s-end" hint="A safe, unauthenticated URL, e.g. a status or health route.">
          <Input id="s-end" name="endpoint" type="url" defaultValue={service?.endpoint ?? ''} placeholder="https://api.example.com/health" className="font-mono" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Provider status feed" htmlFor="s-prov" hint="Correlates provider-reported incidents.">
            <Select id="s-prov" name="providerSlug" defaultValue={service?.providerSlug ?? ''}>
              <option value="">None</option>
              {(providers.data ?? []).map((p) => <option key={p.slug} value={p.slug}>{p.name}</option>)}
            </Select>
          </Field>
          <Field label="Documentation URL" htmlFor="s-doc"><Input id="s-doc" name="documentationUrl" type="url" defaultValue={service?.documentationUrl ?? ''} /></Field>
        </div>
        <fieldset className="grid grid-cols-3 gap-3 rounded-md border border-line p-3">
          <legend className="px-1 text-xs font-medium">Monitoring</legend>
          <label className="col-span-3 flex items-center gap-2 text-[13px]"><input type="checkbox" name="monitoringEnabled" defaultChecked={service?.monitoringEnabled ?? true} /> Enable scheduled checks</label>
          <Field label="Method" htmlFor="s-m"><Select id="s-m" name="checkMethod" defaultValue={service?.checkMethod ?? 'GET'}><option>GET</option><option>HEAD</option></Select></Field>
          <Field label="Every (min)" htmlFor="s-i"><Input id="s-i" name="intervalMinutes" type="number" min={1} max={60} defaultValue={(service?.intervalSeconds ?? 300) / 60} /></Field>
          <Field label="Timeout (s)" htmlFor="s-t"><Input id="s-t" name="timeoutSeconds" type="number" min={1} max={30} defaultValue={(service?.timeoutMs ?? 10000) / 1000} /></Field>
          <Field label="Status from" htmlFor="s-min"><Input id="s-min" name="expectedStatusMin" type="number" min={100} max={599} defaultValue={service?.expectedStatusMin ?? 200} /></Field>
          <Field label="Status to" htmlFor="s-max"><Input id="s-max" name="expectedStatusMax" type="number" min={100} max={599} defaultValue={service?.expectedStatusMax ?? 399} /></Field>
          <Field label="Slow above (ms)" htmlFor="s-lat"><Input id="s-lat" name="degradedLatencyMs" type="number" min={50} max={30000} defaultValue={service?.degradedLatencyMs ?? 2000} /></Field>
        </fieldset>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button type="submit" disabled={m.isPending}>{m.isPending ? 'Saving…' : service ? 'Save changes' : 'Register service'}</Button>
        </div>
      </form>
    </Dialog>
  );
}
