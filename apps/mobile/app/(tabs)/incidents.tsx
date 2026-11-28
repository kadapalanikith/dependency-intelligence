import { useInfiniteQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, RefreshControl, Text, View } from 'react-native';
import { api, errorMessage, useSession } from '@/session';
import { ago, Empty, ErrorView, Loading, Row, SeverityPill, useTheme } from '@/ui';

const FILTERS = [
  { key: 'OPEN', label: 'Open' },
  { key: '', label: 'All' },
  { key: 'RESOLVED', label: 'Resolved' },
] as const;

export default function Incidents() {
  const t = useTheme();
  const { orgId } = useSession();
  const [status, setStatus] = useState<string>('OPEN');
  const q = useInfiniteQuery({
    queryKey: ['incidents-m', orgId, status],
    queryFn: ({ pageParam }) => api.incidents.list(orgId, { status: status || undefined, page: pageParam, pageSize: 30 }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page * last.pageSize < last.total ? last.page + 1 : undefined),
    enabled: !!orgId,
  });
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flexDirection: 'row', gap: 8, padding: 12 }} accessibilityRole="tablist">
        {FILTERS.map((f) => (
          <Pressable key={f.label} accessibilityRole="tab" accessibilityState={{ selected: status === f.key }} onPress={() => setStatus(f.key)} style={{ paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999, backgroundColor: status === f.key ? t.accent : t.surface, borderWidth: 1, borderColor: t.border }}>
            <Text style={{ color: status === f.key ? t.accentText : t.text, fontWeight: '600' }}>{f.label}</Text>
          </Pressable>
        ))}
      </View>
      {q.isLoading ? <Loading /> : q.isError ? <ErrorView message={errorMessage(q.error)} onRetry={() => q.refetch()} /> : (
        <FlatList
          data={items}
          keyExtractor={(i) => i.id}
          contentContainerStyle={{ backgroundColor: t.surface }}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} />}
          onEndReached={() => q.hasNextPage && q.fetchNextPage()}
          ListEmptyComponent={<Empty title="No incidents" body="Incidents open automatically from confirmed outages, critical advisories and provider reports." />}
          renderItem={({ item }) => (
            <Row title={item.title} subtitle={`${item.status.toLowerCase()} · ${item.kind.toLowerCase()} · ${ago(item.openedAt)}${item.affectedProjects.length ? ` · ${item.affectedProjects.map((p) => p.name).join(', ')}` : ''}`} right={<SeverityPill severity={item.severity} />} onPress={() => router.push(`/incident/${item.id}`)} />
          )}
        />
      )}
    </View>
  );
}
