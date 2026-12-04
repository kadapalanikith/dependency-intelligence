import { useState } from 'react';
import { AuthFrame } from './auth-screen';
import { api, errorMessage, useSession } from './session';
import { Button, FormError, Input } from './ui';

export function NoOrg() {
  const { refetchOrgs, selectOrg, signOut } = useSession();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <AuthFrame title="Create your organization" note="It holds your projects, dependencies and services. If you were invited, open the invitation link instead.">
      <Input label="Organization name" value={name} onChangeText={setName} maxLength={80} />
      <FormError>{error}</FormError>
      <Button
        title="Create organization"
        busy={busy}
        disabled={name.trim().length < 2}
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
      <Button title="Sign out" variant="secondary" onPress={() => void signOut()} />
    </AuthFrame>
  );
}
