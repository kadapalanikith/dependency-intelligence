import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { DependencyList } from '@/dependency-list';
import { api, useSession } from '@/session';
import { Band, Button, canWrite, Chips, Empty, Load, Panel, plural, Row, Screen, Text } from '@/ui';

export default function Inventory() {
  const { orgId, org } = useSession();
  const [view, setView] = useState<'projects' | 'deps'>('projects');
  const q = useQuery({ queryKey: ['projects', orgId], queryFn: () => api.projects.list(orgId), enabled: !!orgId });
  const risk = useQuery({ queryKey: ['risk', orgId], queryFn: () => api.analytics.risk(orgId), enabled: !!orgId });
  const score = new Map(risk.data?.map((r) => [r.projectId, r.score]));
  const band = (
    <>
      <Text v="title" style={{ marginBottom: 14 }}>What you depend on</Text>
      <Chips label="Inventory view" value={view} onChange={setView} options={[{ key: 'projects', label: 'Projects' }, { key: 'deps', label: 'Dependencies' }]} />
    </>
  );
  if (view === 'deps') return <DependencyList head={<Band>{band}</Band>} />;
  return (
    <Screen q={q} band={band}>
      <Load q={q}>
        {(d) =>
          d.length === 0 ? (
            <Empty title="No projects yet" body="A project groups the repositories, packages and services that ship together." action={canWrite(org?.role) ? { title: 'Create a project', onPress: () => router.push('/project/edit') } : undefined} />
          ) : (
            <>
              <Panel title={plural(d.length, 'project')} note="Highest risk first" flush>
                {[...d].sort((a, b) => (score.get(b.id) ?? 0) - (score.get(a.id) ?? 0)).map((p, i) => (
                  <Row
                    key={p.id}
                    title={p.name}
                    sub={`${plural(p.counts.dependencies, 'package')}, ${plural(p.counts.services, 'service')}${p.counts.openIncidents ? `, ${plural(p.counts.openIncidents, 'open incident')}` : ''}`}
                    right={score.has(p.id) ? <View style={{ alignItems: 'flex-end' }}><Text v="figure">{score.get(p.id)}</Text><Text v="small" tone="textMuted">risk</Text></View> : undefined}
                    onPress={() => router.push(`/project/${p.id}`)}
                    last={i === d.length - 1}
                  />
                ))}
              </Panel>
              {canWrite(org?.role) ? <Button title="Create a project" variant="secondary" onPress={() => router.push('/project/edit')} /> : null}
            </>
          )
        }
      </Load>
    </Screen>
  );
}
