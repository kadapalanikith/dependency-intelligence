import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { RISK_DISCLAIMER } from '@di/shared-types';
import { api, useSession } from '@/session';
import { ago, Button, canWrite, Columns, Figures, Load, Panel, Row, Screen, Skeleton, StatusBadge, Text } from '@/ui';
import { RiskFactors, RiskGauge, RiskHistory } from '@/viz';

export default function ProjectScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { orgId, org } = useSession();
  const p = useQuery({ queryKey: ['project', orgId, id], queryFn: () => api.projects.get(orgId, id), enabled: !!orgId });
  const risk = useQuery({ queryKey: ['project-risk', orgId, id], queryFn: () => api.projects.risk(orgId, id), enabled: !!orgId });
  const services = useQuery({ queryKey: ['services', orgId, id], queryFn: () => api.services.list(orgId, { projectId: id }), enabled: !!orgId });
  const d = p.data;
  return (
    <Screen
      q={{ ...p, refetch: () => { void risk.refetch(); void services.refetch(); return p.refetch(); } }}
      band={
        d ? (
          <>
            <Text v="title">{d.name}</Text>
            {d.description ? <Text v="small" tone="textMuted" style={{ marginTop: 4 }}>{d.description}</Text> : null}
            <Text v="small" style={{ height: 16 }}> </Text>
            <Figures items={[{ label: 'Dependencies', value: d.counts.dependencies }, { label: 'Services', value: d.counts.services }, { label: 'Repositories', value: d.counts.repositories }, { label: 'Open incidents', value: d.counts.openIncidents }]} />
          </>
        ) : undefined
      }
    >
      <Load q={p} skeleton={<Skeleton figures />}>
        {(pd) => (
          <Columns
            left={
              <>
                <Panel title="Risk" note={risk.data ? `Computed ${ago(risk.data.computedAt)}${risk.data.previousScore !== null ? `, previously ${risk.data.previousScore}` : ''}` : undefined}>
                  <Load q={risk} skeleton={<Skeleton rows={3} />}>
                    {(r) => (
                      <>
                        <RiskGauge score={r.score} level={r.level} />
                        <RiskFactors factors={r.factors} />
                        <Text v="small" tone="textSubtle" style={{ marginTop: 12 }}>{RISK_DISCLAIMER}</Text>
                      </>
                    )}
                  </Load>
                </Panel>
              </>
            }
            right={
              <>
                <Panel title="Risk history"><Load q={risk} skeleton={<Skeleton rows={2} />}>{(r) => <RiskHistory history={r.history} />}</Load></Panel>
                <Panel title="Services" flush={!!services.data?.length}>
                  <Load q={services} skeleton={<Skeleton rows={2} />}>
                    {(list) => list.length === 0 ? <Text v="small" tone="textMuted">No services registered for this project.</Text> : list.map((s, i) => <Row key={s.id} title={s.name} sub={s.environment.toLowerCase()} right={<StatusBadge status={s.status} monitored={s.monitoringEnabled} />} onPress={() => router.push(`/service/${s.id}`)} last={i === list.length - 1} />)}
                  </Load>
                </Panel>
                <Button title="View dependencies" onPress={() => router.push({ pathname: '/dependencies', params: { projectId: pd.id, project: pd.name } })} />
                {canWrite(org?.role) ? <Button title="Edit details" variant="secondary" onPress={() => router.push({ pathname: '/project/edit', params: { id: pd.id } })} /> : null}
              </>
            }
          />
        )}
      </Load>
    </Screen>
  );
}
