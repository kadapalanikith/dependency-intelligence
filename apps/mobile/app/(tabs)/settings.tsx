import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Alert, ScrollView, Switch, Text, View } from 'react-native';
import type { NotificationEvent, NotificationPreferenceDto } from '@di/shared-types';
import { registerForPush } from '@/push';
import { api, API_URL, useSession } from '@/session';
import { Button, Row, Section, useTheme } from '@/ui';

const LABEL: Record<NotificationEvent, string> = {
  SERVICE_OUTAGE: 'Outages',
  SERVICE_DEGRADED: 'Degradations',
  SERVICE_RECOVERED: 'Recoveries',
  CRITICAL_VULNERABILITY: 'Critical vulnerabilities',
  MALICIOUS_PACKAGE: 'Malicious packages',
  PROVIDER_INCIDENT: 'Provider incidents',
  DEPENDENCY_DEPRECATED: 'Deprecations',
};

export default function Settings() {
  const t = useTheme();
  const qc = useQueryClient();
  const { user, orgs, org, selectOrg, signOut } = useSession();
  const prefsQ = useQuery({ queryKey: ['prefs'], queryFn: () => api.notifications.preferences() });
  const [prefs, setPrefs] = useState<NotificationPreferenceDto[]>([]);
  const [pushMsg, setPushMsg] = useState<string | null>(null);
  useEffect(() => setPrefs(prefsQ.data ?? []), [prefsQ.data]);
  const save = useMutation({ mutationFn: (p: NotificationPreferenceDto[]) => api.notifications.updatePreferences(p), onSuccess: (d) => qc.setQueryData(['prefs'], d) });

  const toggle = (event: NotificationEvent, key: 'push' | 'email') => {
    const next = prefs.map((p) => (p.event === event ? { ...p, [key]: !p[key] } : p));
    setPrefs(next);
    save.mutate(next);
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 16, maxWidth: 720, width: '100%', alignSelf: 'center' }}>
      <Section title="Account">
        <Row title={user?.name ?? ''} subtitle={user?.email} last />
      </Section>

      {orgs.length > 1 ? (
        <Section title="Organization">
          {orgs.map((o, i) => (
            <Row key={o.id} title={o.name} subtitle={o.role.toLowerCase()} right={o.id === org?.id ? <Text style={{ color: t.accent, fontWeight: '700' }}>✓</Text> : undefined} onPress={() => selectOrg(o.id)} last={i === orgs.length - 1} />
          ))}
        </Section>
      ) : null}

      <Section title="Push notifications" footer={pushMsg ?? 'Alerts are delivered to this device for the events enabled below.'}>
        <View style={{ padding: 12 }}>
          <Button title="Enable push on this device" variant="secondary" onPress={async () => { const r = await registerForPush(); setPushMsg(r.ok ? 'This device is registered for push notifications.' : r.reason); }} />
        </View>
      </Section>

      <Section title="Alert preferences">
        {prefs.map((p, i) => (
          <View key={p.event} style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: i === prefs.length - 1 ? 0 : 0.5, borderBottomColor: t.border }}>
            <Text style={{ flex: 1, color: t.text, fontSize: 15 }}>{LABEL[p.event]}</Text>
            <Text style={{ color: t.textSubtle, fontSize: 12, marginRight: 4 }}>Push</Text>
            <Switch accessibilityLabel={`${LABEL[p.event]} push`} value={p.push} onValueChange={() => toggle(p.event, 'push')} />
            <Text style={{ color: t.textSubtle, fontSize: 12, marginLeft: 12, marginRight: 4 }}>Email</Text>
            <Switch accessibilityLabel={`${LABEL[p.event]} email`} value={p.email} onValueChange={() => toggle(p.event, 'email')} />
          </View>
        ))}
      </Section>

      <Section title="About" footer={`API: ${API_URL}`}>
        <Row title="Sign out" onPress={() => Alert.alert('Sign out?', undefined, [{ text: 'Cancel', style: 'cancel' }, { text: 'Sign out', style: 'destructive', onPress: () => void signOut() }])} last />
      </Section>
    </ScrollView>
  );
}
