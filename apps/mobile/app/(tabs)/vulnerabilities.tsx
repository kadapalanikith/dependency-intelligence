import { useInfiniteQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { FlatList, RefreshControl, View } from 'react-native';
import { api, errorMessage, useSession } from '@/session';
import { Empty, ErrorView, Loading, Row, SeverityPill, useTheme } from '@/ui';

export default function Vulnerabilities() {
  const t = useTheme();
  const { orgId } = useSession();
  const q = useInfiniteQuery({
    queryKey: ['vulns-m', orgId],
    queryFn: ({ pageParam }) => api.vulnerabilities.list(orgId, { page: pageParam, pageSize: 40 }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page * last.pageSize < last.total ? last.page + 1 : undefined),
    enabled: !!orgId,
  });
  if (q.isLoading) return <Loading />;
  if (q.isError) return <ErrorView message={errorMessage(q.error)} onRetry={() => q.refetch()} />;
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <View style={{ flex: 1 }}>
      <FlatList
        data={items}
        keyExtractor={(f) => `${f.advisory.id}-${f.dependencyId}`}
        contentContainerStyle={{ backgroundColor: t.surface }}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} />}
        onEndReached={() => q.hasNextPage && q.fetchNextPage()}
        ListEmptyComponent={<Empty icon="shield-checkmark-outline" title="No open findings" body="No known advisory affects your installed versions." />}
        renderItem={({ item: f }) => (
          <Row
            titleMono
            title={`${f.packageName}@${f.installedVersion}`}
            subtitle={`${f.advisory.malicious ? 'MALICIOUS · ' : ''}${f.advisory.sourceId} · ${f.projectName}${f.patchedVersions[0] ? ` · fix ${f.patchedVersions[0]}` : ' · no fix'}`}
            right={<SeverityPill severity={f.advisory.severity} />}
            onPress={() => router.push(`/advisory/${f.advisory.id}`)}
          />
        )}
      />
    </View>
  );
}
