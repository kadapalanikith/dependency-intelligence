import Constants from 'expo-constants';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Switch, View } from 'react-native';
import type { NotificationEvent, NotificationPreferenceDto } from '@di/shared-types';
import { confirm } from '@/confirm';
import { registerForPush } from '@/push';
import { api, errorMessage, useSession } from '@/session';
import { Button, Columns, FormError, Load, Panel, Row, Screen, Text, useTheme } from '@/ui';

const LABEL: Record<NotificationEvent, string> = {
  SERVICE_OUTAGE: 'Outage confirmed',
  SERVICE_DEGRADED: 'Degraded or suspected',
  SERVICE_RECOVERED: 'Recovered',
  CRITICAL_VULNERABILITY: 'Critical vulnerability',
  MALICIOUS_PACKAGE: 'Malicious package',
  PROVIDER_INCIDENT: 'Provider incident',
  DEPENDENCY_DEPRECATED: 'Dependency deprecated',
};
const CHANNELS = [['push', 'Push'], ['email', 'Email'], ['inApp', 'In app']] as const;

export default function Settings() {
  const t = useTheme();
  const qc = useQueryClient();
  const { user, orgs, org, selectOrg, signOut } = useSession();
  const prefsQ = useQuery({ queryKey: ['prefs'], queryFn: () => api.notifications.preferences() });
  const [prefs, setPrefs] = useState<NotificationPreferenceDto[]>([]);
  const [pushMsg, setPushMsg] = useState<string | null>(null);
  useEffect(() => setPrefs(prefsQ.data ?? []), [prefsQ.data]);
  const save = useMutation({
    mutationFn: (p: NotificationPreferenceDto[]) => api.notifications.updatePreferences(p),
    onSuccess: (d) => qc.setQueryData(['prefs'], d),
    onError: () => setPrefs(prefsQ.data ?? []), // show what is actually stored
  });
  const toggle = (event: NotificationEvent, key: 'push' | 'email' | 'inApp') => {
    const next = prefs.map((p) => (p.event === event ? { ...p, [key]: !p[key] } : p));
    setPrefs(next);
    save.mutate(next);
  };
  return (
    <Screen band={<><Text v="title">{user?.name}</Text><Text v="small" tone="textMuted">{user?.email}</Text></>}>
      <Columns
        left={
          <>
            <Panel title="Organization" flush>
              {orgs.map((o) => <Row key={o.id} title={o.name} sub={o.role.toLowerCase()} right={orgs.length > 1 && o.id === org?.id ? <Text v="small" tone="accent">Current</Text> : undefined} onPress={orgs.length > 1 && o.id !== org?.id ? () => selectOrg(o.id) : undefined} />)}
              <Row title="Members and invitations" strong={false} onPress={() => router.push('/organization')} last />
            </Panel>
            <Panel title="This device">
              <View style={{ gap: 10 }}>
                <Text v="small" tone="textMuted">Push alerts arrive here for the events enabled on this page.</Text>
                <Button title="Enable push on this device" variant="secondary" onPress={async () => { const r = await registerForPush(); setPushMsg(r.ok ? 'This device is registered for push notifications.' : r.reason); }} />
                {pushMsg ? <Text v="small" accessibilityLiveRegion="polite">{pushMsg}</Text> : null}
              </View>
            </Panel>
          </>
        }
        right={
          <Panel title="Alerts" note="Saved as you change them" flush>
            <View style={{ paddingHorizontal: 16 }}><FormError>{save.isError ? `Not saved. ${errorMessage(save.error)}` : null}</FormError></View>
            <Load q={prefsQ}>
              {() => prefs.map((p, i) => (
                <View key={p.event} style={{ paddingHorizontal: 16, paddingVertical: 12, gap: 8, borderTopWidth: i ? 1 : 0, borderTopColor: t.border }}>
                  <Text v="strong">{LABEL[p.event]}</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 18 }}>
                    {CHANNELS.map(([key, name]) => (
                      <View key={key} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 }}>
                        <Switch accessibilityLabel={`${LABEL[p.event]}, ${name}`} value={p[key]} onValueChange={() => toggle(p.event, key)} trackColor={{ true: t.accent, false: t.textSubtle }} thumbColor={t.surface} {...({ activeThumbColor: t.surface } as object)} />
                        <Text v="small" tone="textMuted">{name}</Text>
                      </View>
                    ))}
                  </View>
                </View>
              ))}
            </Load>
          </Panel>
        }
      />
      <Button title="Sign out" variant="secondary" onPress={async () => { if (await confirm('Sign out?', 'You need your password to sign back in.', 'Sign out', true)) void signOut(); }} />
      <Text v="small" tone="textSubtle">Version {Constants.expoConfig?.version}</Text>
    </Screen>
  );
}
