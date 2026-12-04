import { Link } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AuthArt, LogoMark } from './glyphs';
import { api, errorMessage, useSession } from './session';
import { font, useStageColors } from './theme';
import { Button, FormError, Input, Stage, Text, useTheme, useWide } from './ui';

/** Stage above, sheet below. Tablets put them side by side like the website. */
export function AuthFrame({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  const t = useTheme();
  const c = useStageColors();
  const wide = useWide();
  const { top, bottom } = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, flexDirection: wide ? 'row' : 'column', backgroundColor: t.background }}>
      <Stage style={wide ? { flex: 1, paddingTop: top + 28, justifyContent: 'space-between' } : { paddingTop: top + 14 }}>
        <View style={{ paddingHorizontal: 24, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <LogoMark color={c.accent} />
          <Text v="strong">Dependency Intelligence</Text>
        </View>
        <View style={{ height: wide ? 320 : 120, overflow: 'hidden' }}><AuthArt height={wide ? 320 : 120} dim={c.borderStrong} accent={c.accent} background={c.background} /></View>
        {wide ? <Text v="hero" plain style={{ padding: 24, paddingBottom: bottom + 32 }}>Are we affected, and where?</Text> : null}
      </Stage>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1, padding: 24, paddingBottom: bottom + 24, justifyContent: wide ? 'center' : 'flex-start' }} keyboardShouldPersistTaps="handled">
        <View style={{ width: '100%', maxWidth: 420, alignSelf: 'center', gap: 16 }}>
          <View style={{ gap: 4 }}>
            <Text v="title">{title}</Text>
            {note ? <Text tone="textMuted">{note}</Text> : null}
          </View>
          {children}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

export function AuthLink({ href, children }: { href: string; children: string }) {
  const t = useTheme();
  return <Link href={href as never} style={{ color: t.accent, fontFamily: font.medium, fontSize: 15, paddingVertical: 12 }}>{children}</Link>;
}

export function AuthScreen({ mode }: { mode: 'login' | 'register' }) {
  const { signIn, register } = useSession();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const login = mode === 'login';

  async function submit() {
    if (busy) return;
    setError(null);
    if (!login && password.length < 12) return setError('Password must be at least 12 characters.');
    setBusy(true);
    try {
      if (login) await signIn(email.trim(), password);
      else await register(name.trim(), email.trim(), password);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthFrame title={login ? 'Sign in' : 'Create account'}>
      {login ? null : <Input label="Name" value={name} onChangeText={setName} autoComplete="name" textContentType="name" />}
      <Input label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" textContentType="emailAddress" />
      <Input label="Password" hint={login ? undefined : '12 characters or more'} value={password} onChangeText={setPassword} secureTextEntry autoComplete={login ? 'current-password' : 'new-password'} textContentType={login ? 'password' : 'newPassword'} returnKeyType="go" onSubmitEditing={() => void submit()} />
      <FormError>{error}</FormError>
      <Button title={login ? 'Sign in' : 'Create account'} busy={busy} disabled={!email || !password || (!login && !name.trim())} onPress={() => void submit()} />
      <View>
        {login ? <AuthLink href="/(auth)/forgot">Forgot your password?</AuthLink> : null}
        <AuthLink href={login ? '/(auth)/register' : '/(auth)/login'}>{login ? 'New here? Create an account' : 'Have an account? Sign in'}</AuthLink>
      </View>
    </AuthFrame>
  );
}

/** Asks for a reset link. The reset itself happens on the website, where the emailed link opens. */
export function ForgotScreen() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <AuthFrame title={sent ? 'Check your email' : 'Reset your password'} note={sent ? `If an account exists for ${email.trim()}, a reset link is on its way. It works for one hour.` : 'We will email you a link to choose a new one.'}>
      {sent ? null : (
        <>
          <Input label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" textContentType="emailAddress" />
          <FormError>{error}</FormError>
          <Button
            title="Email me a link"
            busy={busy}
            disabled={!/\S+@\S+\.\S+/.test(email)}
            onPress={async () => {
              setBusy(true);
              setError(null);
              try {
                await api.auth.forgotPassword(email.trim());
                setSent(true);
              } catch (e) {
                setError(errorMessage(e));
              } finally {
                setBusy(false);
              }
            }}
          />
        </>
      )}
      <AuthLink href="/(auth)/login">Back to sign in</AuthLink>
    </AuthFrame>
  );
}
