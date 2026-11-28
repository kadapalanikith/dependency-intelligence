import * as Notifications from 'expo-notifications';
import { router, Stack, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { useColorScheme } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { appRouteFor } from '@/push';
import { SessionProvider, useSession } from '@/session';
import { Loading, useTheme } from '@/ui';

function AuthGate() {
  const { status } = useSession();
  const segments = useSegments();
  const t = useTheme();
  useEffect(() => {
    if (status === 'loading') return;
    const inAuth = segments[0] === '(auth)';
    if (status === 'anonymous' && !inAuth) router.replace('/(auth)/login');
    if (status === 'authenticated' && inAuth) router.replace('/(tabs)');
  }, [status, segments]);

  // Tapping a push notification opens the related screen.
  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((r) => {
      const route = appRouteFor((r.notification.request.content.data as { link?: string } | undefined)?.link);
      if (route) router.push(route as never);
    });
    return () => sub.remove();
  }, []);

  if (status === 'loading') return <Loading />;
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: t.surface },
        headerTintColor: t.accent,
        headerTitleStyle: { color: t.text },
        contentStyle: { backgroundColor: t.background },
        headerBackButtonDisplayMode: 'minimal',
      }}
    >
      <Stack.Screen name="(auth)" options={{ headerShown: false }} />
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="incident/[id]" options={{ title: 'Incident' }} />
      <Stack.Screen name="advisory/[id]" options={{ title: 'Advisory' }} />
      <Stack.Screen name="service/[id]" options={{ title: 'Service' }} />
    </Stack>
  );
}

export default function RootLayout() {
  const scheme = useColorScheme();
  return (
    <SafeAreaProvider>
      <SessionProvider>
        <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
        <AuthGate />
      </SessionProvider>
    </SafeAreaProvider>
  );
}
