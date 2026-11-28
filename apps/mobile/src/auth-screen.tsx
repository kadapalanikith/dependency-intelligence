import { Link } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { errorMessage, useSession } from '@/session';
import { Button, Input, useTheme } from '@/ui';

export function AuthScreen({ mode }: { mode: 'login' | 'register' }) {
  const t = useTheme();
  const { signIn, register } = useSession();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError(null);
    if (mode === 'register' && password.length < 12) return setError('Password must be at least 12 characters');
    setBusy(true);
    try {
      if (mode === 'login') await signIn(email.trim(), password);
      else await register(name.trim(), email.trim(), password);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.background }}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ padding: 24, flexGrow: 1, justifyContent: 'center', maxWidth: 480, width: '100%', alignSelf: 'center' }} keyboardShouldPersistTaps="handled">
          <Text style={{ color: t.accent, fontSize: 12, fontWeight: '600', letterSpacing: 1.6 }}>DEPENDENCY INTELLIGENCE</Text>
          <Text style={{ color: t.text, fontSize: 28, fontWeight: '700', marginTop: 8, marginBottom: 24 }}>{mode === 'login' ? 'Sign in' : 'Create account'}</Text>
          {mode === 'register' ? <Input label="Name" value={name} onChangeText={setName} autoComplete="name" textContentType="name" /> : null}
          <Input label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" textContentType="emailAddress" />
          <Input label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete={mode === 'login' ? 'current-password' : 'new-password'} textContentType={mode === 'login' ? 'password' : 'newPassword'} onSubmitEditing={submit} />
          {error ? <Text accessibilityRole="alert" style={{ color: t.danger, marginBottom: 12 }}>{error}</Text> : null}
          <Button title={busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'} onPress={submit} disabled={busy || !email || !password} />
          <View style={{ marginTop: 20, alignItems: 'center' }}>
            <Link href={mode === 'login' ? '/(auth)/register' : '/(auth)/login'} style={{ color: t.accent, fontSize: 15 }}>
              {mode === 'login' ? 'New here? Create an account' : 'Have an account? Sign in'}
            </Link>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
