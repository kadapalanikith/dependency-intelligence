import { useState } from 'react';
import { Text, View } from 'react-native';
import { api, errorMessage, useSession } from './session';
import { Button, Input, useTheme } from './ui';

export function NoOrg() {
  const t = useTheme();
  const { refetchOrgs, selectOrg } = useSession();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <View style={{ padding: 24, flex: 1, justifyContent: 'center', maxWidth: 480, width: '100%', alignSelf: 'center' }}>
      <Text style={{ color: t.text, fontSize: 22, fontWeight: '700', marginBottom: 8 }}>Create your organization</Text>
      <Text style={{ color: t.textMuted, marginBottom: 20 }}>Organizations hold your projects, dependencies and services. If you were invited, open the invitation link instead.</Text>
      <Input label="Organization name" value={name} onChangeText={setName} />
      {error ? <Text style={{ color: t.danger, marginBottom: 12 }}>{error}</Text> : null}
      <Button
        title={busy ? 'Creating…' : 'Create organization'}
        disabled={busy || name.trim().length < 2}
        onPress={async () => {
          setBusy(true);
          setError(null);
          try {
            const o = await api.organizations.create({ name: name.trim() });
            selectOrg(o.id);
            refetchOrgs();
          } catch (e) {
            setError(errorMessage(e));
          } finally {
            setBusy(false);
          }
        }}
      />
    </View>
  );
}
