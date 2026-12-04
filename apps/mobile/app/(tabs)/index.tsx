import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { View } from 'react-native';
import { HEALTH_STATUSES, overviewFinding, SEVERITIES, titleCase } from '@di/shared-types';
import { healthStatusToken, severityToken } from '@di/design-tokens';
import { SeverityGlyph, StatusGlyph } from '@/glyphs';
import { api, useSession } from '@/session';
import { ago, canWrite, Columns, Empty, Figures, Load, Panel, plural, Row, Screen, SeverityBadge, Skeleton, Stage, Text, useTheme } from '@/ui';
import { LoadMap } from '@/viz';

/** Leads with the finding, then what carries it, then what needs action now. */
export default function Overview() {
  const t = useTheme();
  const { orgId, org } = useSession();
  const q = useQuery({ queryKey: ['overview', orgId], queryFn: () => api.organizations.overview(orgId), enabled: !!orgId, refetchInterval: 60_000 });
  const prov = useQuery({ queryKey: ['provider-incidents', orgId], queryFn: () => api.incidents.providerIncidents(orgId, { scope: 'relevant' }), enabled: !!orgId });
  const o = q.data;
  const open = o?.recentIncidents.filter((i) => i.status !== 'RESOLVED') ?? [];
  const vulns = o ? SEVERITIES.reduce((n, s) => n + o.vulnerabilitiesBySeverity[s], 0) : 0;
  const down = o ? o.servicesByStatus.CONFIRMED_OUTAGE + o.servicesByStatus.SUSPECTED_OUTAGE : 0;

  return (
    <Screen
      q={q}
      band={
        <>
          <Text v="small" tone="textMuted">{org?.name}</Text>
          {o ? (
            <>
              <Text v="hero" style={{ marginTop: 4, marginBottom: 20 }}>{overviewFinding(o)}</Text>
              <Figures
                items={[
                  { label: 'Open findings', value: vulns, hint: `${o.vulnerabilitiesBySeverity.CRITICAL} critical, ${o.vulnerabilitiesBySeverity.HIGH} high` },
                  { label: 'Services watched', value: o.services, hint: down ? `${down} down or suspected` : 'none down' },
                  { label: 'Open incidents', value: o.openIncidents },
                  { label: 'Provider incidents', value: o.activeProviderIncidents, hint: 'affecting your providers' },
                  { label: 'Projects', value: o.projects },
                  { label: 'Packages tracked', value: o.dependencies.toLocaleString() },
                ]}
              />
              <View style={{ marginTop: 22 }}>
                {o.topRisks.length === 0 ? (
                  <Empty title="No projects yet" body="Create a project, then connect a repository or register dependencies. The load map draws itself from the first evidence found." action={canWrite(org?.role) ? { title: 'Create a project', onPress: () => router.push('/project/edit') } : undefined} />
                ) : (
                  <LoadMap risks={o.topRisks} />
                )}
              </View>
            </>
          ) : q.isError || q.fetchStatus === 'paused' ? null : (
            <Stage><Skeleton figures rows={4} /></Stage>
          )}
        </>
      }
    >
      <Load q={q} skeleton={<Skeleton rows={4} />}>
        {(d) => {
          const max = Math.max(1, ...SEVERITIES.map((s) => d.vulnerabilitiesBySeverity[s]));
          return (
            <Columns
              left={
                <>
                  <Panel title="Needs attention" flush={open.length > 0}>
                    {open.length === 0 ? (
                      <Empty clear title="No open incidents" body="Incidents open automatically from confirmed outages, critical advisories and provider reports." />
                    ) : (
                      open.map((i, n) => <Row key={i.id} title={i.title} sub={`${titleCase(i.kind)}, opened ${ago(i.openedAt)}${i.affectedProjects.length ? `, reaches ${plural(i.affectedProjects.length, 'project')}` : ''}`} right={<SeverityBadge severity={i.severity} />} onPress={() => router.push(`/incident/${i.id}`)} last={n === open.length - 1} />)
                    )}
                  </Panel>
                  <Panel title="Reported by your providers" note="From official status pages, separate from our own checks." flush={!!prov.data?.length}>
                    {!prov.data ? <Text v="small" tone="textMuted">{prov.isError ? 'Provider reports could not be loaded.' : 'Loading provider reports.'}</Text> : prov.data.length === 0 ? (
                      <Text v="small" tone="textMuted">No active incidents reported by providers your services use.</Text>
                    ) : (
                      prov.data.slice(0, 5).map((p, n, all) => <Row key={p.id} title={`${p.providerName}: ${p.title}`} sub={`${titleCase(p.status)} since ${ago(p.startedAt)}`} last={n === all.length - 1} />)
                    )}
                  </Panel>
                </>
              }
              right={
                <>
                  <Panel title="Findings by severity" action={{ title: 'View findings', onPress: () => router.push('/(tabs)/vulnerabilities') }}>
                    {vulns === 0 ? (
                      <Text v="small" tone="textMuted">No open findings for dependencies with a known installed version.</Text>
                    ) : (
                      <View style={{ gap: 12 }}>
                        {SEVERITIES.map((s) => (
                          <View key={s} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                            <SeverityGlyph severity={s} color={t.severity[severityToken[s]].fg} />
                            <Text v="small" style={{ width: 70 }}>{titleCase(s)}</Text>
                            <View style={{ flex: 1, height: 8 }}><View style={{ height: 8, width: `${(d.vulnerabilitiesBySeverity[s] / max) * 100}%`, backgroundColor: t.accent, borderTopRightRadius: 4, borderBottomRightRadius: 4 }} /></View>
                            <Text v="strong" style={{ minWidth: 28, textAlign: 'right' }}>{d.vulnerabilitiesBySeverity[s]}</Text>
                          </View>
                        ))}
                      </View>
                    )}
                  </Panel>
                  <Panel title="Service health" action={{ title: 'Open monitoring', onPress: () => router.push('/(tabs)/services') }}>
                    {d.services === 0 ? <Text v="small" tone="textMuted">No services registered.</Text> : (
                      <View style={{ gap: 12 }}>
                        {HEALTH_STATUSES.filter((h) => d.servicesByStatus[h] > 0).map((h) => (
                          <View key={h} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                            <StatusGlyph status={h} color={t.status[healthStatusToken[h]].fg} size={12} />
                            <Text v="small" style={{ flex: 1 }}>{titleCase(h)}</Text>
                            <Text v="strong">{d.servicesByStatus[h]}</Text>
                          </View>
                        ))}
                      </View>
                    )}
                  </Panel>
                </>
              }
            />
          );
        }}
      </Load>
    </Screen>
  );
}
