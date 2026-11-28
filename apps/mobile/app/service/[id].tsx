import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import { api, errorMessage, useSession } from '@/session';
import { ago, Button, ErrorView, Loading, Metric, mono, Row, Section, StatusPill, useTheme } from '@/ui';

export default function ServiceScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useTheme();
  const qc = useQueryClient();
  const { orgId, org } = useSession();
  const [msg, setMsg] = useState<string | null>(null);
  const s = useQuery({ queryKey: ['service', orgId, id], queryFn: () => api.services.get(orgId, id), enabled: !!orgId });
  const m = useQuery({ queryKey: ['metrics', orgId, id, 24], queryFn: () => api.services.metrics(orgId, id, 24), enabled: !!orgId });
  const checks = useQuery({ queryKey: ['checks-m', orgId, id], queryFn: () => api.services.checks(orgId, id, { limit: 15 }), enabled: !!orgId });
  const checkNow = useMutation({
    mutationFn: () => api.services.checkNow(orgId, id),
    onSuccess: () => {
      setMsg('Check queued');
      setTimeout(() => void qc.invalidateQueries({ queryKey: ['checks-m', orgId, id] }), 4000);
    },
    onError: (e) => setMsg(errorMessage(e)),
  });
  if (s.isLoading) return <Loading />;
  if (s.isError) return <ErrorView message={errorMessage(s.error)} onRetry={() => s.refetch()} />;
  const svc = s.data!;
  const mm = m.data;
  const list = checks.data ?? [];
  return (
    <ScrollView
      contentContainerStyle={{ padding: 16, maxWidth: 720, width: '100%', alignSelf: 'center' }}
      refreshControl={
        <RefreshControl
          refreshing={s.isRefetching}
          onRefresh={() => {
            void s.refetch();
            void m.refetch();
            void checks.refetch();
          }}
        />
      }
    >
      <Stack.Screen options={{ title: svc.name }} />
      <StatusPill status={svc.status} />
      <Text style={{ color: t.text, marginTop: 8, marginBottom: 4 }}>{svc.statusReason ?? 'No observations yet.'}</Text>
      <Text style={{ color: t.textSubtle, fontFamily: mono, fontSize: 12, marginBottom: 16 }}>{svc.endpoint ?? 'no endpoint'}</Text>
      {mm && mm.sampleCount > 0 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 24 }}>
          <Metric label="Uptime 24h" value={`${mm.uptimePercent}%`} />
          <Metric label="p50" value={mm.p50LatencyMs !== null ? `${mm.p50LatencyMs}ms` : '—'} />
          <Metric label="p95" value={mm.p95LatencyMs !== null ? `${mm.p95LatencyMs}ms` : 'n<20'} />
          <Metric label="Checks" value={mm.sampleCount} />
        </View>
      ) : null}
      {svc.monitoringEnabled && org?.role !== 'VIEWER' ? (
        <View style={{ marginBottom: 20 }}>
          <Button title="Check now" variant="secondary" disabled={checkNow.isPending} onPress={() => checkNow.mutate()} />
          {msg ? <Text style={{ color: t.textMuted, marginTop: 6, textAlign: 'center' }}>{msg}</Text> : null}
        </View>
      ) : null}
      <Section title="Recent checks">
        {list.length === 0 ? (
          <Row title="No checks yet" last />
        ) : (
          list.map((c, i) => (
            <Row
              key={c.id}
              title={c.outcome === 'SUCCESS' ? `HTTP ${c.httpStatus}` : c.outcome.replace('_', ' ').toLowerCase()}
              subtitle={`${ago(c.checkedAt)}${c.latencyMs !== null ? ` · ${c.latencyMs} ms` : ''}${c.error ? ` · ${c.error}` : ''}`}
              last={i === list.length - 1}
            />
          ))
        )}
      </Section>
    </ScrollView>
  );
}
