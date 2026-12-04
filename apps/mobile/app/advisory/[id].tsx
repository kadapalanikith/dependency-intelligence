import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { Linking, View } from 'react-native';
import { titleCase } from '@di/shared-types';
import { api, useSession } from '@/session';
import { Columns, Facts, Figures, Load, Panel, plural, Row, Screen, SeverityBadge, Skeleton, Text } from '@/ui';
import { RouteMap } from '@/viz';

export default function AdvisoryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { orgId } = useSession();
  const q = useQuery({ queryKey: ['advisory', orgId, id], queryFn: () => api.vulnerabilities.advisory(orgId, id), enabled: !!orgId });
  const d = q.data;
  return (
    <Screen
      q={q}
      band={
        d ? (
          <>
            <Text v="monoTitle">{d.advisory.sourceId}</Text>
            <View style={{ flexDirection: 'row', marginVertical: 8 }}><SeverityBadge severity={d.advisory.severity} /></View>
            {d.advisory.malicious ? <Text v="strong" tone="danger">Malicious package. Remove it and rotate anything it could read.</Text> : null}
            <Text style={{ marginBottom: 18 }}>{d.advisory.summary}</Text>
            <Figures items={[{ label: 'Projects affected', value: d.impact.projects.length }, { label: 'CVSS score', value: d.advisory.cvssScore?.toFixed(1) ?? 'Not given' }]} />
          </>
        ) : undefined
      }
    >
      <Load q={q} skeleton={<Skeleton figures />}>
        {({ advisory: a, impact }) => {
          const refs = a.references.filter((r) => /^https:\/\//.test(r.url)).slice(0, 8);
          return (
            <Columns
              left={
                <>
                  <Panel title={`Impact (${plural(impact.projects.length, 'project')})`}>
                    <RouteMap origin={{ label: a.sourceId, sub: a.summary ?? undefined, mono: true }} stops={impact.projects.map((p) => ({ id: p.id, label: p.name, sub: [p.installedVersions.join(', '), ...p.repositories].filter(Boolean).join('  '), onPress: () => router.push(`/project/${p.id}`) }))} empty="No tracked dependency has an affected version installed." />
                  </Panel>
                </>
              }
              right={
                <>
                  {a.details ? <Panel title="Details"><Text v="small">{a.details}</Text></Panel> : null}
                  <Panel title="Record">
                    <Facts items={[{ label: 'Aliases', value: a.aliases.join(', '), mono: true }, { label: 'CVSS vector', value: a.cvssVector, mono: true }, { label: 'Source', value: a.source === 'GHSA' ? 'GitHub Advisory Database' : 'OSV' }, { label: 'Published', value: a.publishedAt ? new Date(a.publishedAt).toLocaleDateString() : null }, { label: 'Withdrawn', value: a.withdrawnAt ? new Date(a.withdrawnAt).toLocaleDateString() : null }]} />
                  </Panel>
                  {refs.length ? <Panel title="References" flush>{refs.map((r, i) => <Row key={r.url} strong={false} title={r.url.replace(/^https:\/\//, '')} sub={titleCase(r.type)} onPress={() => void Linking.openURL(r.url)} last={i === refs.length - 1} />)}</Panel> : null}
                </>
              }
            />
          );
        }}
      </Load>
    </Screen>
  );
}
