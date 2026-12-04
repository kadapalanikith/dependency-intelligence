import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';
import { hasRole, titleCase, type Role } from '@di/shared-types';
import { confirm } from '@/confirm';
import { api, errorMessage, useSession } from '@/session';
import { ago, Button, Chips, Columns, FormError, Input, Load, Panel, plural, Row, Screen, Text } from '@/ui';

export default function Organization() {
  const { orgId, org, user } = useSession();
  const qc = useQueryClient();
  const admin = !!org && hasRole(org.role, 'ADMIN');
  const members = useQuery({ queryKey: ['members', orgId], queryFn: () => api.organizations.members(orgId), enabled: !!orgId });
  const invites = useQuery({ queryKey: ['invitations', orgId], queryFn: () => api.organizations.invitations(orgId), enabled: !!orgId && admin });
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Exclude<Role, 'OWNER'>>('MEMBER');
  const again = () => void qc.invalidateQueries({ queryKey: ['invitations', orgId] });
  const invite = useMutation({ mutationFn: () => api.organizations.invite(orgId, { email: email.trim(), role }), onSuccess: () => { setEmail(''); again(); } });
  const revoke = useMutation({ mutationFn: (id: string) => api.organizations.revokeInvitation(orgId, id), onSuccess: again });
  return (
    <Screen q={members} avoidKeyboard band={<><Text v="title">{org?.name}</Text><Text v="small" tone="textMuted">{members.data ? `${plural(members.data.length, 'member')}. ` : ''}Your role is {org?.role.toLowerCase()}.</Text></>}>
      <Columns
        left={<Panel title="Members" flush><Load q={members}>{(d) => d.map((m, i) => <Row key={m.userId} title={m.userId === user?.id ? `${m.name} (you)` : m.name} sub={m.email} right={<Text v="small" tone="textMuted">{titleCase(m.role)}</Text>} last={i === d.length - 1} />)}</Load></Panel>}
        right={
          admin ? (
            <>
              <Panel title="Invite a teammate">
                <View style={{ gap: 14 }}>
                  <Input label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
                  <Chips label="Role" value={role} onChange={setRole} options={(['ADMIN', 'MEMBER', 'VIEWER'] as const).map((k) => ({ key: k, label: titleCase(k) }))} />
                  <FormError>{invite.isError ? errorMessage(invite.error) : null}</FormError>
                  <Button title="Send invitation" busy={invite.isPending} disabled={!/\S+@\S+\.\S+/.test(email)} onPress={() => invite.mutate()} />
                </View>
              </Panel>
              <Panel title="Pending invitations" flush={!!invites.data?.length}>
                <Load q={invites}>
                  {(d) => d.length === 0 ? <Text v="small" tone="textMuted">No invitation is waiting.</Text> : d.map((v, i) => <Row key={v.id} title={v.email} sub={`${titleCase(v.role)}, sent ${ago(v.createdAt)}`} right={<Button title="Revoke" variant="secondary" onPress={async () => { if (await confirm('Revoke invitation?', `${v.email} will not be able to join with it.`, 'Revoke', true)) revoke.mutate(v.id); }} />} last={i === d.length - 1} />)}
                </Load>
              </Panel>
            </>
          ) : null
        }
      />
      <Text v="small" tone="textMuted">Roles and removals are managed on the website.</Text>
    </Screen>
  );
}
