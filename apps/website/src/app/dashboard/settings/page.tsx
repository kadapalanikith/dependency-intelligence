'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import type { NotificationEvent, NotificationPreferenceDto } from '@di/shared-types';
import { Badge, Button, EmptyState, ErrorState, Field, FormError, Input, Mono, PageHeader, Panel, Select, Table, TableSkeleton, Td, Th, Tr, timeAgo, titleCase, useConfirm } from '@/components/ui';
import { api, canAdmin, canWrite, errorMessage, useOrg, useSession } from '@/lib/session';

const EVENT_LABEL: Record<NotificationEvent, string> = {
  SERVICE_OUTAGE: 'Service outage confirmed',
  SERVICE_DEGRADED: 'Service degraded or suspected outage',
  SERVICE_RECOVERED: 'Service recovered',
  CRITICAL_VULNERABILITY: 'Critical vulnerability',
  MALICIOUS_PACKAGE: 'Malicious package advisory',
  PROVIDER_INCIDENT: 'Provider-reported incident',
  DEPENDENCY_DEPRECATED: 'Dependency deprecated',
};

export default function Settings() {
  return (
    <>
      <PageHeader title="Settings" description="Your profile, notifications and integrations." />
      <div className="grid items-start gap-6 xl:grid-cols-2">
        <Profile />
        <Notifications />
        <div className="xl:col-span-2" id="github">
          <GitHub />
        </div>
      </div>
    </>
  );
}

function Profile() {
  const { user, setUser } = useSession();
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const save = useMutation({ mutationFn: (name: string) => api.auth.updateProfile(name), onSuccess: (u) => { setUser(u); setMsg('Profile saved'); }, onError: (e) => setError(errorMessage(e)) });
  const resend = useMutation({ mutationFn: () => api.auth.resendVerification(), onError: (e) => setError(errorMessage(e)) });
  const pw = useMutation({
    mutationFn: (b: { current: string; next: string }) => api.auth.changePassword(b.current, b.next),
    onSuccess: () => setMsg('Password changed. Other sessions were signed out.'),
    onError: (e) => setError(errorMessage(e)),
  });
  return (
    <Panel title="Profile">
      <div className="space-y-4">
        <FormError message={error} />
        {msg ? <p role="status" className="text-[13px] text-ok">{msg}</p> : null}
        <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); setError(null); setMsg(null); save.mutate(String(new FormData(e.currentTarget).get('name'))); }}>
          <div className="flex-1"><Field label="Name" htmlFor="pf-name"><Input id="pf-name" name="name" defaultValue={user?.name} /></Field></div>
          <Button type="submit" variant="secondary">Save</Button>
        </form>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted">
          <span>Email: {user?.email}</span>
          {user?.emailVerified ? <span>Confirmed</span> : (
            <>
              <span className="text-warn">Not confirmed</span>
              <Button variant="ghost" size="sm" disabled={resend.isPending || resend.isSuccess} onClick={() => resend.mutate()}>{resend.isSuccess ? 'Check your inbox' : 'Send confirmation link'}</Button>
            </>
          )}
        </div>
        <form className="grid items-start sm:grid-cols-2 gap-2 border-t border-line pt-4" onSubmit={(e) => { e.preventDefault(); setError(null); setMsg(null); const f = new FormData(e.currentTarget); pw.mutate({ current: String(f.get('current')), next: String(f.get('next')) }); e.currentTarget.reset(); }}>
          <Field label="Current password" htmlFor="pw-c"><Input id="pw-c" name="current" type="password" autoComplete="current-password" required /></Field>
          <Field label="New password" htmlFor="pw-n" hint="12+ characters"><Input id="pw-n" name="next" type="password" autoComplete="new-password" minLength={12} required /></Field>
          <Button type="submit" variant="secondary" className="col-span-full w-fit" disabled={pw.isPending}>Change password</Button>
        </form>
      </div>
    </Panel>
  );
}

function Notifications() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['prefs'], queryFn: () => api.notifications.preferences() });
  const [prefs, setPrefs] = useState<NotificationPreferenceDto[]>([]);
  const [perm, setPerm] = useState<NotificationPermission | 'unsupported'>('default');
  useEffect(() => setPrefs(q.data ?? []), [q.data]);
  useEffect(() => setPerm(typeof Notification === 'undefined' ? 'unsupported' : Notification.permission), []);
  const save = useMutation({ mutationFn: () => api.notifications.updatePreferences(prefs), onSuccess: (d) => qc.setQueryData(['prefs'], d) });
  const toggle = (event: NotificationEvent, key: 'email' | 'push' | 'inApp') => setPrefs((p) => p.map((x) => (x.event === event ? { ...x, [key]: !x[key] } : x)));

  return (
    <Panel title="Notifications" flush actions={<Button size="sm" variant="secondary" disabled={save.isPending} onClick={() => save.mutate()}>{save.isSuccess && !save.isPending ? 'Saved' : 'Save'}</Button>}>
      {q.isLoading ? <TableSkeleton cols={4} rows={7} /> : q.isError ? <ErrorState error={q.error} retry={() => q.refetch()} /> : (
        <Table>
          <thead><tr><Th>Event</Th><Th className="text-center">Email</Th><Th className="text-center">Mobile push</Th><Th className="text-center">In-app</Th></tr></thead>
          <tbody>
            {prefs.map((p) => (
              <tr key={p.event}>
                <Td className="text-[13px]">{EVENT_LABEL[p.event]}</Td>
                {(['email', 'push', 'inApp'] as const).map((k) => (
                  <Td key={k} className="text-center"><input type="checkbox" aria-label={`${EVENT_LABEL[p.event]} via ${k}`} checked={p[k]} onChange={() => toggle(p.event, k)} /></Td>
                ))}
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3 text-[13px]">
        <span className="text-muted">Browser notifications (while the dashboard is open in a background tab): <strong className="text-fg">{perm === 'unsupported' ? 'not supported' : perm}</strong></span>
        {perm === 'default' ? <Button size="sm" variant="secondary" onClick={async () => setPerm(await Notification.requestPermission())}>Enable</Button> : null}
      </div>
    </Panel>
  );
}

function GitHub() {
  const confirm = useConfirm();
  const { orgId, org } = useOrg();
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const status = useQuery({ queryKey: ['github', orgId], queryFn: () => api.github.status(orgId) });
  const repos = useQuery({ queryKey: ['repositories', orgId], queryFn: () => api.github.repositories(orgId), refetchInterval: 15_000 });
  const projects = useQuery({ queryKey: ['projects', orgId], queryFn: () => api.projects.list(orgId) });
  const onErr = (e: unknown) => setError(errorMessage(e));
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['repositories', orgId] });
    void qc.invalidateQueries({ queryKey: ['github', orgId] });
  };
  const connect = useMutation({ mutationFn: () => api.github.installUrl(orgId), onSuccess: ({ url }) => (window.location.href = url), onError: onErr });
  const sync = useMutation({ mutationFn: () => api.github.syncRepositories(orgId), onSuccess: refresh, onError: onErr });
  const link = useMutation({ mutationFn: ({ id, projectId }: { id: string; projectId: string | null }) => api.github.linkRepository(orgId, id, projectId), onSuccess: refresh, onError: onErr });
  const scan = useMutation({ mutationFn: (id: string) => api.github.scan(orgId, id), onSuccess: refresh, onError: onErr });
  const disconnect = useMutation({ mutationFn: (id: string) => api.github.disconnect(orgId, id), onSuccess: refresh, onError: onErr });
  const admin = canAdmin(org?.role);
  const writable = canWrite(org?.role);

  return (
    <Panel
      title="GitHub"
      flush
      actions={
        status.data?.configured ? (
          <div className="flex gap-2">
            {status.data.installations.length && writable ? <Button size="sm" variant="ghost" disabled={sync.isPending} onClick={() => sync.mutate()}>Refresh repositories</Button> : null}
            {admin ? <Button size="sm" onClick={() => connect.mutate()} disabled={connect.isPending}>{status.data.installations.length ? 'Add installation' : 'Connect GitHub'}</Button> : null}
          </div>
        ) : null
      }
    >
      <div className="px-4 pt-3 empty:hidden"><FormError message={error} /></div>
      {status.isLoading ? <TableSkeleton cols={3} rows={2} /> : status.isError ? <ErrorState error={status.error} retry={() => status.refetch()} /> : !status.data?.configured ? (
        <EmptyState title="GitHub integration is not configured on this server" description="An administrator must set GITHUB_APP_ID, GITHUB_APP_SLUG, GITHUB_APP_PRIVATE_KEY, GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET and GITHUB_WEBHOOK_SECRET. You can still register dependencies manually." />
      ) : !status.data.installations.length ? (
        <EmptyState title="Not connected" description="Install the GitHub App on your account or organization. It requests read-only access to repository contents and metadata." />
      ) : (
        <>
          <ul className="flex flex-wrap gap-2 px-4 py-3">
            {status.data.installations.map((i) => (
              <li key={i.id} className="flex items-center gap-2 rounded-md border border-line px-2 py-1 text-[13px]">
                <Mono>{i.accountLogin}</Mono><span className="text-xs text-muted">{i.accountType.toLowerCase()}</span>
                {admin ? <button className="text-xs text-danger hover:underline" onClick={async () => (await confirm({ title: `Disconnect ${i.accountLogin}?`, description: 'Its repositories and scanned dependencies will be removed. Uninstall the app on GitHub to revoke access completely.', action: 'Disconnect' })) && disconnect.mutate(i.id)}>Disconnect</button> : null}
              </li>
            ))}
          </ul>
          {repos.isLoading ? <TableSkeleton cols={4} /> : (
            <Table stack>
              <thead><tr><Th>Repository</Th><Th>Project</Th><Th>Last scan</Th><Th><span className="sr-only">Actions</span></Th></tr></thead>
              <tbody>
                {(repos.data ?? []).map((r) => (
                  <Tr key={r.id}>
                    <Td><div><Mono className="font-semibold">{r.fullName}</Mono>{r.private ? <Badge className="ml-1.5 bg-sunken text-muted">private</Badge> : null}<p className="text-xs text-subtle">{r.defaultBranch}</p></div></Td>
                    <Td label="Project">
                      <Select aria-label={`Project for ${r.fullName}`} disabled={!writable} value={r.projectId ?? ''} className="h-8 w-44 text-[13px]" onChange={(e) => link.mutate({ id: r.id, projectId: e.target.value || null })}>
                        <option value="">Not linked</option>
                        {(projects.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                      </Select>
                    </Td>
                    <Td label="Last scan" className="text-xs">
                      {r.lastScan ? (
                        <span title={r.lastScan.error ?? undefined}>
                          <Badge className={r.lastScan.status === 'SUCCEEDED' ? 'bg-ok-bg text-ok' : r.lastScan.status === 'FAILED' ? 'bg-down-bg text-down' : 'bg-sunken text-muted'}>{titleCase(r.lastScan.status)}</Badge>
                          <span className="ml-1.5 text-muted">{r.lastScan.dependencyCount} packages, {timeAgo(r.lastScan.finishedAt ?? r.lastScan.createdAt)}</span>
                          {r.lastScan.error ? <p className="max-w-xs truncate text-danger">{r.lastScan.error}</p> : null}
                        </span>
                      ) : <span className="text-subtle">never scanned</span>}
                    </Td>
                    <Td className="text-right">{writable && r.projectId ? <Button size="sm" variant="ghost" onClick={() => scan.mutate(r.id)}>Scan now</Button> : null}</Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          )}
        </>
      )}
    </Panel>
  );
}

