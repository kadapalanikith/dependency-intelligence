import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { duration, titleCase } from '@di/shared-types';
import { api, useSession } from '@/session';
import { Band, Chips, Empty, ListScreen, plural, Row, SeverityBadge, Text } from '@/ui';
import { IncidentLanes } from '@/viz';

export default function Incidents() {
  const { orgId } = useSession();
  const [status, setStatus] = useState<'' | 'OPEN' | 'MONITORING' | 'RESOLVED'>('');
  const recent = useQuery({ queryKey: ['incidents-recent', orgId], queryFn: () => api.incidents.list(orgId, { pageSize: 8 }), enabled: !!orgId, refetchInterval: 60_000 });
  const q = useInfiniteQuery({
    queryKey: ['incidents-m', orgId, status],
    queryFn: ({ pageParam }) => api.incidents.list(orgId, { status: status || undefined, page: pageParam, pageSize: 30 }),
    initialPageParam: 1,
    getNextPageParam: (l) => (l.page * l.pageSize < l.total ? l.page + 1 : undefined),
    placeholderData: keepPreviousData,
    enabled: !!orgId,
  });
  return (
    <ListScreen
      q={q}
      keyOf={(i) => i.id}
      head={
        <>
          <Band>
            <Text v="title" style={{ marginBottom: recent.data?.items.length ? 12 : 0 }}>Incidents</Text>
            {recent.data ? <IncidentLanes items={recent.data.items} /> : null}
          </Band>
          <View style={{ paddingHorizontal: 16, paddingVertical: 14, width: '100%', maxWidth: 1080, alignSelf: 'center' }}>
            <Chips label="Incident status" value={status} onChange={setStatus} options={[{ key: '', label: 'All' }, { key: 'OPEN', label: 'Open' }, { key: 'MONITORING', label: 'Monitoring' }, { key: 'RESOLVED', label: 'Resolved' }]} />
          </View>
        </>
      }
      empty={status ? <Empty title={`No ${status.toLowerCase()} incidents`} action={{ title: 'Show all', onPress: () => setStatus('') }} /> : <Empty clear title="No incidents" body="Incidents open automatically from confirmed outages, critical advisories and provider reports." />}
      render={(i) => (
        <Row
          title={i.title}
          sub={`${titleCase(i.kind)}, ${i.status.toLowerCase()} ${i.resolvedAt ? 'after' : 'for'} ${duration(i.openedAt, i.resolvedAt)}${i.affectedProjects.length ? `. Reaches ${i.affectedProjects.length < 3 ? i.affectedProjects.map((p) => p.name).join(' and ') : plural(i.affectedProjects.length, 'project')}` : ''}`}
          right={<SeverityBadge severity={i.severity} />}
          onPress={() => router.push(`/incident/${i.id}`)}
        />
      )}
    />
  );
}
