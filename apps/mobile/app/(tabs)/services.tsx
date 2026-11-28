import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { FlatList, RefreshControl, View } from 'react-native';
import { api, errorMessage, useSession } from '@/session';
import { ago, Empty, ErrorView, Loading, Row, StatusPill, useTheme } from '@/ui';

const ORDER = { CONFIRMED_OUTAGE: 0, SUSPECTED_OUTAGE: 1, DEGRADED: 2, MAINTENANCE: 3, UNKNOWN: 4, HEALTHY: 5 } as const;

export default function Services() {
  const t = useTheme();
  const { orgId } = useSession();
  const q = useQuery({ queryKey: ['services', orgId], queryFn: () => api.services.list(orgId), enabled: !!orgId, refetchInterval: 30_000 });
  if (q.isLoading) return <Loading />;
  if (q.isError) return <ErrorView message={errorMessage(q.error)} onRetry={() => q.refetch()} />;
  const items = [...(q.data ?? [])].sort((a, b) => ORDER[a.status] - ORDER[b.status]);
  return (
    <View style={{ flex: 1 }}>
      <FlatList
        data={items}
        keyExtractor={(s) => s.id}
        contentContainerStyle={{ backgroundColor: t.surface }}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} />}
        ListEmptyComponent={<Empty icon="server-outline" title="No services registered" body="Register services from the web dashboard." />}
        renderItem={({ item: s }) => (
          <Row title={s.name} subtitle={`${s.projectName} · ${s.monitoringEnabled ? `checked ${ago(s.lastCheckedAt)}` : 'not monitored'}`} right={<StatusPill status={s.status} />} onPress={() => router.push(`/service/${s.id}`)} />
        )}
      />
    </View>
  );
}
