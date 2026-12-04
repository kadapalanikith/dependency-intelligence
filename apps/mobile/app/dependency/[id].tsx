import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { gapText } from '@/dependency-list';
import { api, useSession } from '@/session';
import { ago, Badge, Columns, Facts, Figures, Load, Panel, Row, Screen, SeverityBadge, Skeleton, Text, useTheme } from '@/ui';
import { RouteMap } from '@/viz';

export default function DependencyScreen() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { orgId } = useSession();
  const q = useQuery({ queryKey: ['dependency', orgId, id], queryFn: () => api.dependencies.get(orgId, id), enabled: !!orgId });
  const d = q.data;
  const gap = d ? gapText(d.installedVersion, d.latestVersion) : null;
  return (
    <Screen
      q={q}
      band={
        d ? (
          <>
            <Text v="monoTitle">{d.name}</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8, marginBottom: 18 }}>
              <Badge label={d.ecosystem} />
              {d.direct === null ? null : <Badge label={d.direct ? 'Direct' : 'Transitive'} />}
              {d.deprecated ? <Badge label="Deprecated" fg={t.status.degraded.fg} bg={t.status.degraded.bg} /> : null}
            </View>
            <Figures items={[{ label: 'Installed', value: d.installedVersion ?? 'Unpinned', hint: gap ?? undefined }, { label: 'Latest', value: d.latestVersion ?? 'Unknown' }, { label: 'Findings', value: d.findings.length }, { label: 'Projects', value: 1 + d.otherProjects.length }]} />
          </>
        ) : undefined
      }
    >
      <Load q={q} skeleton={<Skeleton figures />}>
        {(x) => (
          <Columns
            left={
              <Panel title="Where it is used" note="Found in manifests and lockfiles. This does not show that the code runs.">
                <RouteMap
                  origin={{ label: x.name, sub: `${x.ecosystem} package`, mono: true }}
                  stops={[{ id: x.projectId, label: x.projectName, sub: x.installedVersion ?? 'unpinned', onPress: () => router.push(`/project/${x.projectId}`) }, ...x.otherProjects.map((p) => ({ id: p.id, label: p.name, sub: p.version ?? 'unpinned', onPress: () => router.push(`/project/${p.id}`) }))]}
                  empty=""
                />
              </Panel>
            }
            right={
              <>
                <Panel title="Known vulnerabilities" flush={x.findings.length > 0}>
                  {x.findings.length === 0 ? <Text v="small" tone="textMuted">{x.installedVersion ? 'No known advisory affects the installed version.' : 'No installed version is known, so advisories cannot be matched.'}</Text> : x.findings.map((f, i) => <Row key={f.advisory.id} mono title={f.advisory.sourceId} sub={`${f.advisory.summary ?? ''}\n${f.patchedVersions[0] ? `Fixed in ${f.patchedVersions[0]}` : 'No fixed version published'}`} right={<SeverityBadge severity={f.advisory.severity} />} onPress={() => router.push(`/advisory/${f.advisory.id}`)} last={i === x.findings.length - 1} />)}
                </Panel>
                <Panel title="Provenance">
                  <Facts items={[{ label: 'Constraint', value: x.declaredConstraint, mono: true }, { label: 'Repository', value: x.repositoryFullName, mono: true }, { label: 'Found in', value: x.manifestPath, mono: true }, { label: 'Source', value: x.source === 'SCAN' ? 'Repository scan' : 'Registered manually' }, { label: 'Last seen', value: ago(x.updatedAt) }]} />
                </Panel>
              </>
            }
          />
        )}
      </Load>
    </Screen>
  );
}
