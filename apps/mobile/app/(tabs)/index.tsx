import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import { api, errorMessage, useSession } from '@/session';
import { ago, Empty, ErrorView, Loading, Metric, Row, Section, SeverityPill, useTheme } from '@/ui';
import { NoOrg } from '@/no-org';

/** Mobile overview prioritises what needs action now, not the full desktop dashboard. */
export default function Overview() {
  const t = useTheme();
  const { orgId, org } = useSession();
  const q = useQuery({ queryKey: ['overview', orgId], queryFn: () => api.organizations.overview(orgId), enabled: !!orgId, refetchInterval: 60_000 });
  if (!org) return <NoOrg />;
  if (q.isLoading) return <Loading />;
  if (q.isError) return <ErrorView message={errorMessage(q.error)} onRetry={() => q.refetch()} />;
  const o = q.data!;
  const down = o.servicesByStatus.CONFIRMED_OUTAGE + o.servicesByStatus.SUSPECTED_OUTAGE;
  const degraded = o.servicesByStatus.DEGRADED;
  const crit = o.vulnerabilitiesBySeverity.CRITICAL;
  const open = o.recentIncidents.filter((i) => i.status !== 'RESOLVED');

  return (
    <ScrollView contentContainerStyle={{ padding: 16, maxWidth: 900, width: '100%', alignSelf: 'center' }} refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} />}>
      <Text style={{ color: t.textMuted, marginBottom: 12 }}>{org.name}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 24 }}>
        <Metric label="Services down" value={down} tone={down ? t.status.outage.fg : t.status.healthy.fg} />
        <Metric label="Degraded" value={degraded} tone={degraded ? t.status.degraded.fg : undefined} />
        <Metric label="Critical vulns" value={crit} tone={crit ? t.severity.critical.fg : undefined} />
        <Metric label="Open incidents" value={o.openIncidents} />
      </View>

      <Section title="Needs attention">
        {open.length === 0 ? (
          <Empty title="All clear" body="No open incidents right now." />
        ) : (
          open.map((i, idx) => (
            <Row key={i.id} title={i.title} subtitle={`${i.kind.toLowerCase()} · ${ago(i.openedAt)}`} right={<SeverityPill severity={i.severity} />} onPress={() => router.push(`/incident/${i.id}`)} last={idx === open.length - 1} />
          ))
        )}
      </Section>

      <Section title="Project risk" footer="Risk scores are prioritisation aids derived from stored evidence, not security guarantees.">
        {o.topRisks.length === 0 ? (
          <Empty icon="folder-open-outline" title="No projects yet" />
        ) : (
          o.topRisks.map((r, idx) => (
            <Row key={r.projectId} title={r.projectName} subtitle={r.factors.slice(0, 2).map((f) => `${f.label} +${f.points}`).join(' · ') || 'No risk evidence'} right={<Text style={{ color: t.text, fontWeight: '700', fontSize: 17 }}>{r.score}</Text>} last={idx === o.topRisks.length - 1} />
          ))
        )}
      </Section>

      <Section title="Footprint">
        <Row title="Projects" right={<Text style={{ color: t.textMuted }}>{o.projects}</Text>} />
        <Row title="Dependencies" right={<Text style={{ color: t.textMuted }}>{o.dependencies}</Text>} />
        <Row title="Provider incidents affecting you" right={<Text style={{ color: t.textMuted }}>{o.activeProviderIncidents}</Text>} last />
      </Section>
    </ScrollView>
  );
}
