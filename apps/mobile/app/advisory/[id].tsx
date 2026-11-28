import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { Linking, ScrollView, Text } from 'react-native';
import { api, errorMessage, useSession } from '@/session';
import { ErrorView, Loading, mono, Row, Section, SeverityPill, useTheme } from '@/ui';

export default function AdvisoryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useTheme();
  const { orgId } = useSession();
  const q = useQuery({ queryKey: ['advisory', orgId, id], queryFn: () => api.vulnerabilities.advisory(orgId, id), enabled: !!orgId });
  if (q.isLoading) return <Loading />;
  if (q.isError) return <ErrorView message={errorMessage(q.error)} onRetry={() => q.refetch()} />;
  const { advisory: a, impact } = q.data!;
  const refs = a.references.filter((r) => /^https:\/\//.test(r.url)).slice(0, 8);
  return (
    <ScrollView contentContainerStyle={{ padding: 16, maxWidth: 720, width: '100%', alignSelf: 'center' }}>
      <SeverityPill severity={a.severity} />
      <Text style={{ color: t.text, fontSize: 20, fontWeight: '700', marginTop: 8, fontFamily: mono }}>{a.sourceId}</Text>
      {a.malicious ? <Text style={{ color: t.danger, fontWeight: '700', marginTop: 4 }}>Malicious package: remove immediately</Text> : null}
      <Text style={{ color: t.text, marginTop: 8, marginBottom: 16, lineHeight: 21 }}>{a.summary}</Text>
      <Section title={`Impact (${impact.projects.length})`}>
        {impact.projects.length === 0 ? (
          <Row title="No current dependency affected" last />
        ) : (
          impact.projects.map((p, i) => (
            <Row key={p.id} title={p.name} subtitle={`${p.installedVersions.join(', ')}${p.repositories.length ? ` · ${p.repositories.join(', ')}` : ''}`} last={i === impact.projects.length - 1} />
          ))
        )}
      </Section>
      <Section title="Record">
        <Row title="Aliases" subtitle={a.aliases.join(', ') || '—'} />
        <Row title="CVSS" subtitle={a.cvssScore !== null ? `${a.cvssScore.toFixed(1)} ${a.cvssVector ?? ''}` : (a.cvssVector ?? 'not provided')} />
        <Row title="Source" subtitle={a.source === 'GHSA' ? 'GitHub Advisory Database via OSV' : 'OSV'} last />
      </Section>
      {refs.length ? (
        <Section title="References">
          {refs.map((r, i) => (
            <Row key={r.url} title={r.url.replace(/^https:\/\//, '')} subtitle={r.type.toLowerCase()} onPress={() => void Linking.openURL(r.url)} last={i === refs.length - 1} />
          ))}
        </Section>
      ) : null}
    </ScrollView>
  );
}
