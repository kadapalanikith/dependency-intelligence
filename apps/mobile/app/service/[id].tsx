import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { titleCase } from '@di/shared-types';
import { api, errorMessage, useSession } from '@/session';
import { ago, Button, canWrite, Columns, Facts, Figures, Load, Panel, Row, Screen, Skeleton, StatusBadge, Text } from '@/ui';
import { Heartbeat, LatencyChart } from '@/viz';

export default function ServiceScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const qc = useQueryClient();
  const { orgId, org } = useSession();
  const [msg, setMsg] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const on = { enabled: !!orgId };
  const s = useQuery({ queryKey: ['service', orgId, id], queryFn: () => api.services.get(orgId, id), ...on });
  const m = useQuery({ queryKey: ['metrics', orgId, id, 24], queryFn: () => api.services.metrics(orgId, id, 24), ...on });
  const checks = useQuery({ queryKey: ['checks-m', orgId, id], queryFn: () => api.services.checks(orgId, id, { limit: 12 }), ...on });
  const checkNow = useMutation({
    mutationFn: () => api.services.checkNow(orgId, id),
    onSuccess: () => {
      setMsg('Check queued. Results appear here in a few seconds.');
      timer.current = setTimeout(() => {
        for (const k of ['checks-m', 'service', 'metrics']) void qc.invalidateQueries({ queryKey: [k, orgId, id] });
        setMsg(null);
      }, 5000);
    },
    onError: (e) => setMsg(errorMessage(e)),
  });
  const ms = (v: number | null, few = 'Too few') => (v === null ? few : `${v} ms`);
  return (
    <Screen
      q={{ ...s, refetch: () => { void m.refetch(); void checks.refetch(); return s.refetch(); } }}
      band={
        s.data ? (
          <>
            <Text v="title">{s.data.name}</Text>
            <View style={{ flexDirection: 'row', marginVertical: 8 }}><StatusBadge status={s.data.status} monitored={s.data.monitoringEnabled} /></View>
            <Text style={{ marginBottom: m.data?.sampleCount ? 18 : 0 }}>{s.data.statusReason ?? 'No observations yet.'}</Text>
            {m.data?.sampleCount ? <Figures items={[{ label: 'Uptime, 24 h', value: m.data.uptimePercent === null ? 'Unknown' : `${m.data.uptimePercent}%` }, { label: 'Median latency', value: ms(m.data.p50LatencyMs) }, { label: '95th percentile', value: ms(m.data.p95LatencyMs) }, { label: 'Checks', value: m.data.sampleCount }]} /> : null}
          </>
        ) : undefined
      }
    >
      <Load q={s} skeleton={<Skeleton figures />}>
        {(svc) => (
          <Columns
            left={
              <>
                <Panel title="Check results" note="Last 24 hours. Tall bars had failures.">
                  <Load q={m} skeleton={<Skeleton rows={2} />}>{(d) => (d.sampleCount ? <View style={{ gap: 24 }}><Heartbeat series={d.series} /><View style={{ gap: 14 }}><Text v="small" tone="textMuted">Average latency</Text><LatencyChart series={d.series} threshold={svc.degradedLatencyMs} /></View></View> : <Text v="small" tone="textMuted">No checks in the last 24 hours.</Text>)}</Load>
                </Panel>
                {svc.monitoringEnabled && canWrite(org?.role) ? (
                  <View style={{ gap: 8 }}>
                    <Button title="Check now" variant="secondary" busy={checkNow.isPending} onPress={() => checkNow.mutate()} />
                    {msg ? <Text v="small" tone="textMuted" accessibilityLiveRegion="polite">{msg}</Text> : null}
                  </View>
                ) : null}
              </>
            }
            right={
              <>
                <Panel title="Recent checks" flush={!!checks.data?.length}>
                  <Load q={checks} skeleton={<Skeleton rows={3} />}>
                    {(list) => list.length === 0 ? <Text v="small" tone="textMuted">No checks yet.</Text> : list.map((c, i) => <Row key={c.id} strong={false} title={c.outcome === 'SUCCESS' ? `HTTP ${c.httpStatus}` : titleCase(c.outcome)} sub={c.error ?? undefined} right={<View style={{ alignItems: 'flex-end' }}><Text v="small">{c.latencyMs !== null ? `${c.latencyMs} ms` : 'No response'}</Text><Text v="small" tone="textMuted">{ago(c.checkedAt)}</Text></View>} last={i === list.length - 1} />)}
                  </Load>
                </Panel>
                <Panel title="Configuration">
                  <Facts items={[{ label: 'Endpoint', value: svc.endpoint ?? 'none', mono: true }, { label: 'Method', value: svc.checkMethod }, { label: 'Every', value: `${Math.round(svc.intervalSeconds / 60)} min, timeout ${svc.timeoutMs / 1000} s` }, { label: 'Expected', value: `${svc.expectedStatusMin}–${svc.expectedStatusMax}` }, { label: 'Slow above', value: `${svc.degradedLatencyMs} ms` }, { label: 'Provider feed', value: svc.providerSlug }]} />
                </Panel>
                <Button title={`Open ${svc.projectName}`} variant="secondary" onPress={() => router.push(`/project/${svc.projectId}`)} />
              </>
            }
          />
        )}
      </Load>
    </Screen>
  );
}
