import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { api, useSession } from '@/session';
import { ago, Columns, Empty, Load, Panel, Row, Screen, Skeleton, StatusBadge, Text } from '@/ui';

const ORDER = { CONFIRMED_OUTAGE: 0, SUSPECTED_OUTAGE: 1, DEGRADED: 2, MAINTENANCE: 3, UNKNOWN: 4, HEALTHY: 5 } as const;

export default function Services() {
  const { orgId } = useSession();
  const q = useQuery({ queryKey: ['services', orgId], queryFn: () => api.services.list(orgId), enabled: !!orgId, refetchInterval: 30_000 });
  const list = [...(q.data ?? [])].sort((a, b) => ORDER[a.status] - ORDER[b.status]);
  const trouble = list.filter((s) => ORDER[s.status] < 3);
  const rest = list.filter((s) => ORDER[s.status] >= 3);
  const rows = (items: typeof list) => items.map((s, i) => <Row key={s.id} title={s.name} sub={`${s.projectName}, ${s.environment.toLowerCase()}. Checked ${ago(s.lastCheckedAt)}`} right={<StatusBadge status={s.status} monitored={s.monitoringEnabled} />} onPress={() => router.push(`/service/${s.id}`)} last={i === items.length - 1} />);
  return (
    <Screen
      q={q}
      band={
        <>
          <Text v="title">{!q.data ? 'Monitoring' : !list.length ? 'No services are watched yet' : trouble.length ? `${trouble.length} of ${list.length} services need a look` : 'No service shows a problem'}</Text>
          <Text v="small" tone="textMuted" style={{ marginTop: 4 }}>Our own checks, worst first.</Text>
        </>
      }
    >
      <Load q={q} skeleton={<Skeleton rows={6} />}>
        {() =>
          list.length === 0 ? (
            <Empty title="No services registered" body="Register a service and its health endpoint on the website. Checks start on the next cycle." />
          ) : trouble.length && rest.length ? (
            <Columns left={<Panel title="Needs a look" flush>{rows(trouble)}</Panel>} right={<Panel title="Everything else" flush>{rows(rest)}</Panel>} />
          ) : (
            <Panel title="Services" flush>{rows(list)}</Panel>
          )
        }
      </Load>
    </Screen>
  );
}
