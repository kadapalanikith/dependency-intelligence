import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { router, Tabs } from 'expo-router';
import type { ColorValue } from 'react-native';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api, useSession } from '@/session';
import { font, useStageColors, useTheme, useWide } from '@/theme';

function HeaderActions() {
  const c = useStageColors();
  const { orgId } = useSession();
  const q = useQuery({ queryKey: ['notifications-unread', orgId], queryFn: () => api.notifications.list(orgId, { unread: 'true', pageSize: 1 }), enabled: !!orgId, refetchInterval: 60_000 });
  const unread = q.data?.total ?? 0;
  const hit = { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' } as const;
  return (
    <View style={{ flexDirection: 'row', paddingRight: 6 }}>
      <Pressable accessibilityRole="button" accessibilityLabel={unread ? `Notifications, ${unread} unread` : 'Notifications'} onPress={() => router.push('/notifications')} style={hit}>
        <Ionicons name="notifications-outline" size={21} color={c.text} />
        {unread ? <View style={{ position: 'absolute', right: 11, top: 10, width: 9, height: 9, borderRadius: 5, backgroundColor: c.accent, borderWidth: 1.5, borderColor: c.background }} /> : null}
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Settings" onPress={() => router.push('/settings')} style={hit}>
        <Ionicons name="settings-outline" size={21} color={c.text} />
      </Pressable>
    </View>
  );
}

export default function TabsLayout() {
  const c = useStageColors();
  const t = useTheme();
  const wide = useWide();
  const { bottom } = useSafeAreaInsets();
  const icon = (name: keyof typeof Ionicons.glyphMap) => ({ color }: { color: ColorValue }) => <Ionicons name={name} color={color as string} size={22} />;
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: c.accent,
        tabBarInactiveTintColor: c.textMuted,
        tabBarLabelStyle: { fontFamily: font.medium, fontSize: 12, lineHeight: 16 },
        tabBarStyle: { backgroundColor: c.background, borderTopColor: c.border, borderRightColor: c.border, ...(wide ? {} : { height: 60 + bottom, paddingTop: 4 }) },
        sceneStyle: { backgroundColor: t.background },
        // Tablets get the website's L: rail plus page band in one petrol field.
        tabBarPosition: wide ? 'left' : 'bottom',
        tabBarVariant: wide ? 'material' : 'uikit',
        tabBarLabelPosition: 'below-icon',
        headerStyle: { backgroundColor: c.background },
        headerTitleStyle: { color: c.text, fontFamily: font.semibold, fontSize: 16 },
        headerTitleAlign: 'left',
        headerShadowVisible: false,
        headerRight: () => <HeaderActions />,
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Overview', tabBarIcon: icon('git-network-outline') }} />
      <Tabs.Screen name="inventory" options={{ title: 'Inventory', tabBarIcon: icon('cube-outline') }} />
      <Tabs.Screen name="services" options={{ title: 'Monitoring', tabBarIcon: icon('pulse-outline') }} />
      <Tabs.Screen name="incidents" options={{ title: 'Incidents', tabBarIcon: icon('alert-circle-outline') }} />
      <Tabs.Screen name="vulnerabilities" options={{ title: 'Security', tabBarIcon: icon('shield-outline') }} />
    </Tabs>
  );
}
