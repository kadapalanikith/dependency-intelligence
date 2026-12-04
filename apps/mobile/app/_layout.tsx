import { Archivo_400Regular } from '@expo-google-fonts/archivo/400Regular';
import { Archivo_500Medium } from '@expo-google-fonts/archivo/500Medium';
import { Archivo_600SemiBold } from '@expo-google-fonts/archivo/600SemiBold';
import { Archivo_700Bold } from '@expo-google-fonts/archivo/700Bold';
import { JetBrainsMono_400Regular } from '@expo-google-fonts/jetbrains-mono/400Regular';
import { JetBrainsMono_600SemiBold } from '@expo-google-fonts/jetbrains-mono/600SemiBold';
import { useFonts } from 'expo-font';
import * as Notifications from 'expo-notifications';
import { router, Stack, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Platform, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { NoOrg } from '@/no-org';
import { appRouteFor } from '@/push';
import { SessionProvider, useSession } from '@/session';
import { font, useStageColors, useTheme } from '@/theme';
import { Button, ErrorView, Loading, Stage } from '@/ui';

function Blank() {
  return <Stage style={{ flex: 1 }}><Loading /></Stage>;
}

function AuthGate() {
  const { status, orgState, retry, signOut } = useSession();
  const segments = useSegments();
  const t = useTheme();
  const c = useStageColors();
  const inAuth = segments[0] === '(auth)';
  // While true the navigator is not mounted, so no navigation may happen.
  const blocked = status === 'loading' || status === 'offline' || (status === 'authenticated' && orgState !== 'ready');

  useEffect(() => {
    if (blocked) return;
    if (status === 'anonymous' && !inAuth) router.replace('/(auth)/login');
    if (status === 'authenticated' && inAuth) router.replace('/(tabs)');
  }, [blocked, status, inAuth]);

  // Tapping a push notification opens the related screen (not available on web).
  useEffect(() => {
    if (Platform.OS === 'web' || status !== 'authenticated') return;
    const sub = Notifications.addNotificationResponseReceivedListener((r) => {
      const route = appRouteFor((r.notification.request.content.data as { link?: string } | undefined)?.link);
      if (route) router.push(route as never);
    });
    return () => sub.remove();
  }, [status]);

  if (status === 'loading' || (status === 'authenticated' && orgState === 'loading')) return <Blank />;
  if (status === 'offline' || (status === 'authenticated' && orgState === 'error'))
    return (
      <Stage style={{ flex: 1 }}>
        <SafeAreaView style={{ flex: 1, justifyContent: 'center', padding: 16 }}>
          <ErrorView message="The server can’t be reached. You are still signed in; nothing was lost." onRetry={retry} />
          <Button title="Sign out" variant="secondary" style={{ alignSelf: 'center' }} onPress={() => void signOut()} />
        </SafeAreaView>
      </Stage>
    );
  if (status === 'authenticated' && orgState === 'none') return <NoOrg />;
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: c.background },
        headerTintColor: c.accent,
        headerTitleStyle: { color: c.text, fontFamily: font.semibold, fontSize: 16 },
        headerShadowVisible: false,
        contentStyle: { backgroundColor: t.background },
        headerBackButtonDisplayMode: 'minimal',
      }}
    >
      <Stack.Screen name="(auth)" options={{ headerShown: false }} />
      <Stack.Screen name="(tabs)" options={{ headerShown: false, title: 'Overview' }} />
      <Stack.Screen name="project/[id]" options={{ title: 'Project' }} />
      <Stack.Screen name="project/edit" options={{ title: 'Project details', presentation: 'modal' }} />
      <Stack.Screen name="dependencies" options={{ title: 'Dependencies' }} />
      <Stack.Screen name="dependency/[id]" options={{ title: 'Dependency' }} />
      <Stack.Screen name="incident/[id]" options={{ title: 'Incident' }} />
      <Stack.Screen name="advisory/[id]" options={{ title: 'Advisory' }} />
      <Stack.Screen name="service/[id]" options={{ title: 'Service' }} />
      <Stack.Screen name="notifications" options={{ title: 'Notifications' }} />
      <Stack.Screen name="settings" options={{ title: 'Settings' }} />
      <Stack.Screen name="organization" options={{ title: 'Organization' }} />
    </Stack>
  );
}

export default function RootLayout() {
  const [loaded, failed] = useFonts({ Archivo_400Regular, Archivo_500Medium, Archivo_600SemiBold, Archivo_700Bold, JetBrainsMono_400Regular, JetBrainsMono_600SemiBold });
  // If fonts fail the system font is used; the app never waits on them forever.
  if (!loaded && !failed) return <View style={{ flex: 1, backgroundColor: '#06323A' }} />;
  return (
    <SafeAreaProvider>
      <SessionProvider>
        <StatusBar style="light" />
        <AuthGate />
      </SessionProvider>
    </SafeAreaProvider>
  );
}
