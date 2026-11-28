import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { ScrollView, Text, View } from 'react-native';
import { api, errorMessage, useSession } from '@/session';
import { ago, Button, ErrorView, Loading, Row, Section, SeverityPill, useTheme } from '@/ui';

export default function IncidentScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useTheme();
  const qc = useQueryClient();
  const { orgId, org } = useSession();
  const q = useQuery({ queryKey: ['incident', orgId, id], queryFn: () => api.incidents.get(orgId, id), enabled: !!orgId });
  const resolve = useMutation({
    mutationFn: () => api.incidents.resolve(orgId, id),
    onSuccess: (d) => {
      qc.setQueryData(['incident', orgId, id], d);
      void qc.invalidateQueries({ queryKey: ['incidents-m'] });
    },
  });
  if (q.isLoading) return <Loading />;
  if (q.isError) return <ErrorView message={errorMessage(q.error)} onRetry={() => q.refetch()} />;
  const i = q.data!;
  const events = i.events ?? [];
  return (
    <ScrollView contentContainerStyle={{ padding: 16, maxWidth: 720, width: '100%', alignSelf: 'center' }}>
      <Stack.Screen options={{ title: i.kind === 'PROVIDER' ? 'Provider incident' : 'Incident' }} />
      <SeverityPill severity={i.severity} />
      <Text style={{ color: t.text, fontSize: 22, fontWeight: '700', marginTop: 8 }}>{i.title}</Text>
      <Text style={{ color: t.textMuted, marginTop: 4, marginBottom: 16 }}>
        {i.status.toLowerCase()} · opened {ago(i.openedAt)}
        {i.resolvedAt ? ` · resolved ${ago(i.resolvedAt)}` : ''}
      </Text>
      {i.summary ? <Text style={{ color: t.text, marginBottom: 16, lineHeight: 21 }}>{i.summary}</Text> : null}
      {i.kind === 'PROVIDER' ? <Text style={{ color: t.textSubtle, marginBottom: 16 }}>Reported by the provider status page, not by our own observations.</Text> : null}
      <Section title="Affected projects">
        {i.affectedProjects.map((p, idx) => (
          <Row key={p.id} title={p.name} last={idx === i.affectedProjects.length - 1} />
        ))}
      </Section>
      {i.serviceId ? (
        <Section>
          <Row title="Service observations" onPress={() => router.push(`/service/${i.serviceId}`)} last />
        </Section>
      ) : null}
      {i.advisoryId ? (
        <Section>
          <Row title="Advisory and impact" onPress={() => router.push(`/advisory/${i.advisoryId}`)} last />
        </Section>
      ) : null}
      <Section title="Timeline">
        {events.map((e, idx) => (
          <Row key={e.id} title={e.message} subtitle={`${e.type.replace(/_/g, ' ').toLowerCase()} · ${ago(e.at)}`} last={idx === events.length - 1} />
        ))}
      </Section>
      {i.status !== 'RESOLVED' && org?.role !== 'VIEWER' ? (
        <View style={{ marginBottom: 32 }}>
          <Button title="Mark resolved" variant="secondary" disabled={resolve.isPending} onPress={() => resolve.mutate()} />
        </View>
      ) : null}
    </ScrollView>
  );
}
