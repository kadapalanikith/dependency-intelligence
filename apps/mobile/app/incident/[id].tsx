import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { duration, titleCase } from '@di/shared-types';
import { api, errorMessage, useSession } from '@/session';
import { Badge, Button, canWrite, Columns, Figures, FormError, Load, Panel, Row, Screen, SeverityBadge, Skeleton, Text, useTheme } from '@/ui';
import { RouteMap, Timeline } from '@/viz';
import { confirm } from '@/confirm';

export default function IncidentScreen() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const qc = useQueryClient();
  const { orgId, org } = useSession();
  const q = useQuery({ queryKey: ['incident', orgId, id], queryFn: () => api.incidents.get(orgId, id), enabled: !!orgId });
  const resolve = useMutation({
    mutationFn: () => api.incidents.resolve(orgId, id),
    onSuccess: (d) => {
      qc.setQueryData(['incident', orgId, id], d);
      for (const k of ['incidents-m', 'incidents-recent', 'overview']) void qc.invalidateQueries({ queryKey: [k, orgId] });
    },
  });
  const i = q.data;
  return (
    <Screen
      q={q}
      band={
        i ? (
          <>
            <Text v="title">{i.title}</Text>
            <View style={{ flexDirection: 'row', gap: 8, marginVertical: 10 }}><SeverityBadge severity={i.severity} /><Badge label={titleCase(i.kind)} /></View>
            {i.summary ? <Text style={{ marginBottom: 6 }}>{i.summary}</Text> : null}
            {i.kind === 'PROVIDER' ? <Text v="small" tone="textMuted">Reported by the provider’s status page, not by our own checks.</Text> : null}
            <View style={{ height: 14 }} />
            <Figures items={[{ label: 'Status', value: titleCase(i.status) }, { label: i.resolvedAt ? 'Lasted' : 'Open for', value: duration(i.openedAt, i.resolvedAt) }, { label: 'Projects affected', value: i.affectedProjects.length }]} />
          </>
        ) : undefined
      }
    >
      <Load q={q} skeleton={<Skeleton figures />}>
        {(d) => (
          <Columns
            left={
              <Panel title="Timeline" note="With the time between updates">
                {d.events?.length ? <Timeline events={d.events} /> : <Text v="small" tone="textMuted">No updates recorded.</Text>}
              </Panel>
            }
            right={
              <>
                <Panel title="What it reaches">
                  <RouteMap origin={{ label: titleCase(d.kind), sub: d.status === 'RESOLVED' ? 'Resolved' : 'Ongoing' }} stops={d.affectedProjects.map((p) => ({ id: p.id, label: p.name, onPress: () => router.push(`/project/${p.id}`) }))} empty="No project is linked to this incident." />
                </Panel>
                {d.serviceId || d.advisoryId ? (
                  <Panel title="Evidence" flush>
                    {d.serviceId ? <Row title="Service observations" onPress={() => router.push(`/service/${d.serviceId}`)} last={!d.advisoryId} /> : null}
                    {d.advisoryId ? <Row title="Advisory and impact" onPress={() => router.push(`/advisory/${d.advisoryId}`)} last /> : null}
                  </Panel>
                ) : null}
                {d.status !== 'RESOLVED' && canWrite(org?.role) ? (
                  <View style={{ gap: 8 }}>
                    <Button title="Mark resolved" variant="secondary" busy={resolve.isPending} onPress={async () => { if (await confirm('Mark this incident resolved?', 'It closes for everyone in the organization.', 'Mark resolved')) resolve.mutate(); }} />
                    <FormError>{resolve.isError ? errorMessage(resolve.error) : null}</FormError>
                  </View>
                ) : null}
                <Text v="small" color={t.textSubtle}>Opened {new Date(d.openedAt).toLocaleString()}</Text>
              </>
            }
          />
        )}
      </Load>
    </Screen>
  );
}
