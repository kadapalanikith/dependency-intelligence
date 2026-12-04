'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ROLES, type Role } from '@di/shared-types';
import { Badge, Button, ErrorState, Field, FormError, Input, Mono, PageHeader, Panel, Select, Table, TableSkeleton, Td, Th, Tr, fmtDate, timeAgo, titleCase, useConfirm } from '@/components/ui';
import { api, canAdmin, errorMessage, useOrg, useSession } from '@/lib/session';

export default function OrganizationPage() {
  const { orgId, org, refetch } = useOrg();
  const { user } = useSession();
  const confirm = useConfirm();
  const qc = useQueryClient();
  const admin = canAdmin(org?.role);
  const [error, setError] = useState<string | null>(null);
  const [inviteLink, setInviteLink] = useState<string | null>(null);
  const members = useQuery({ queryKey: ['members', orgId], queryFn: () => api.organizations.members(orgId) });
  const invites = useQuery({ queryKey: ['invitations', orgId], queryFn: () => api.organizations.invitations(orgId), enabled: admin });
  const audit = useQuery({ queryKey: ['audit', orgId], queryFn: () => api.organizations.auditLog(orgId, { pageSize: 25 }), enabled: admin });
  const onErr = (e: unknown) => setError(errorMessage(e));
  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ['members', orgId] });
    void qc.invalidateQueries({ queryKey: ['invitations', orgId] });
    void qc.invalidateQueries({ queryKey: ['audit', orgId] });
  };
  const rename = useMutation({ mutationFn: (name: string) => api.organizations.update(orgId, name), onSuccess: refetch, onError: onErr });
  const invite = useMutation({
    mutationFn: (b: { email: string; role: Role }) => api.organizations.invite(orgId, b as never),
    onSuccess: (i) => {
      setInviteLink(`${window.location.origin}/invite/${i.token}`);
      invalidate();
    },
    onError: onErr,
  });
  const setRole = useMutation({ mutationFn: ({ userId, role }: { userId: string; role: Role }) => api.organizations.updateMember(orgId, userId, role), onSuccess: invalidate, onError: onErr });
  const removeMember = useMutation({ mutationFn: (userId: string) => api.organizations.removeMember(orgId, userId), onSuccess: invalidate, onError: onErr });
  const revoke = useMutation({ mutationFn: (id: string) => api.organizations.revokeInvitation(orgId, id), onSuccess: invalidate, onError: onErr });

  return (
    <>
      <PageHeader title="Organization" description={`Members, roles and invitations for ${org?.name}. Your role: ${org?.role.toLowerCase()}.`} />
      <div className="mb-4 empty:hidden"><FormError message={error} /></div>
      <div className="grid gap-6 xl:grid-cols-3">
        <Panel title="Members" className="xl:col-span-2" flush>
          {members.isLoading ? <TableSkeleton cols={4} /> : members.isError ? <ErrorState error={members.error} retry={() => members.refetch()} /> : (
            <Table stack>
              <thead><tr><Th>Member</Th><Th>Role</Th><Th>Joined</Th><Th><span className="sr-only">Actions</span></Th></tr></thead>
              <tbody>
                {members.data!.map((m) => (
                  <Tr key={m.userId}>
                    <Td><div><span className="text-sm font-semibold">{m.name}</span>{m.userId === user?.id ? <Badge className="ml-1.5 bg-sunken text-subtle">you</Badge> : null}<p className="text-xs text-muted">{m.email}</p></div></Td>
                    <Td label="Role">
                      {admin && m.userId !== user?.id ? (
                        <Select aria-label={`Role for ${m.email}`} value={m.role} className="h-8 w-28 text-[13px]" onChange={(e) => { setError(null); setRole.mutate({ userId: m.userId, role: e.target.value as Role }); }}>
                          {ROLES.map((r) => <option key={r} value={r} disabled={r === 'OWNER' && org?.role !== 'OWNER'}>{titleCase(r)}</option>)}
                        </Select>
                      ) : <span className="text-[13px]">{titleCase(m.role)}</span>}
                    </Td>
                    <Td label="Joined" className="text-xs text-muted">{timeAgo(m.joinedAt)}</Td>
                    <Td className="text-right">
                      {(admin || m.userId === user?.id) ? (
                        <Button variant="ghost" size="sm" onClick={async () => (await confirm(m.userId === user?.id ? { title: 'Leave this organization?', description: 'You will lose access until someone invites you again.', action: 'Leave organization' } : { title: `Remove ${m.name}?`, description: `${m.email} will lose access immediately.`, action: 'Remove member' })) && removeMember.mutate(m.userId)}>
                          {m.userId === user?.id ? 'Leave' : 'Remove'}
                        </Button>
                      ) : null}
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          )}
        </Panel>

        <div className="space-y-4">
          {admin ? (
            <Panel title="Invite a teammate">
              <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); setError(null); setInviteLink(null); const f = new FormData(e.currentTarget); invite.mutate({ email: String(f.get('email')), role: f.get('role') as Role }); }}>
                <Field label="Email" htmlFor="inv-email"><Input id="inv-email" name="email" type="email" required /></Field>
                <Field label="Role" htmlFor="inv-role">
                  <Select id="inv-role" name="role" defaultValue="MEMBER"><option value="VIEWER">Viewer — read only</option><option value="MEMBER">Member — manage projects</option><option value="ADMIN">Admin — manage members</option></Select>
                </Field>
                <Button type="submit" disabled={invite.isPending}>Send invitation</Button>
                {inviteLink ? (
                  <div className="rounded-md border border-line bg-sunken p-2 text-xs">
                    <p className="mb-1 text-muted">An email is sent if SMTP is configured. You can also share this single-use link (expires in 7 days):</p>
                    <Mono className="break-all">{inviteLink}</Mono>
                  </div>
                ) : null}
              </form>
            </Panel>
          ) : null}
          {admin && invites.data?.length ? (
            <Panel title="Pending invitations" flush>
              <ul className="divide-y divide-line">
                {invites.data.map((i) => (
                  <li key={i.id} className="flex items-center justify-between px-4 py-2 text-[13px]">
                    <span>{i.email} <span className="block text-xs text-muted">{titleCase(i.role)}, expires {fmtDate(i.expiresAt)}</span></span>
                    <Button variant="ghost" size="sm" onClick={() => revoke.mutate(i.id)}>Revoke</Button>
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}
          {admin ? (
            <Panel title="Organization name">
              <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); setError(null); rename.mutate(String(new FormData(e.currentTarget).get('name'))); }}>
                <Input aria-label="Organization name" name="name" defaultValue={org?.name} key={org?.id} />
                <Button type="submit" variant="secondary">Save</Button>
              </form>
            </Panel>
          ) : null}
        </div>

        {admin ? (
          <Panel title="Audit log" className="xl:col-span-3" flush>
            {audit.isLoading ? <TableSkeleton cols={4} rows={4} /> : audit.isError ? <ErrorState error={audit.error} retry={() => audit.refetch()} /> : !audit.data?.items.length ? <p className="px-4 py-4 text-[13px] text-muted">No activity recorded yet.</p> : (
              <Table stack>
                <thead><tr><Th>When</Th><Th>Actor</Th><Th>Action</Th><Th>Details</Th></tr></thead>
                <tbody>
                  {(audit.data?.items ?? []).map((a) => (
                    <tr key={a.id}>
                      <Td label="When" className="whitespace-nowrap text-xs text-muted">{fmtDate(a.createdAt)}</Td>
                      <Td label="Actor" className="text-xs">{a.actorEmail ?? 'system'}</Td>
                      <Td label="Action"><Mono>{a.action}</Mono></Td>
                      <Td label="Details" className="max-w-md truncate text-xs text-muted"><Mono>{JSON.stringify(a.metadata)}</Mono></Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Panel>
        ) : null}
      </div>
    </>
  );
}
