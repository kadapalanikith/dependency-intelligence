import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { versionGap } from '@di/shared-types';
import { api, useSession } from './session';
import { Badge, Chips, Empty, Input, ListScreen, Row, SeverityBadge, Text, useTheme } from './ui';

export function gapText(installed: string | null, latest: string | null) {
  const g = versionGap(installed, latest);
  return !g ? null : g === 'current' ? 'up to date' : `${g.by} ${g.part} behind`;
}

export function DependencyList({ projectId, head }: { projectId?: string; head?: React.ReactNode }) {
  const t = useTheme();
  const { orgId } = useSession();
  const [text, setText] = useState('');
  const [term, setTerm] = useState('');
  const [only, setOnly] = useState<'all' | 'vulnerable' | 'direct'>('all');
  useEffect(() => {
    const h = setTimeout(() => setTerm(text.trim()), 300);
    return () => clearTimeout(h);
  }, [text]);
  const q = useInfiniteQuery({
    queryKey: ['deps-m', orgId, projectId, term, only],
    queryFn: ({ pageParam }) => api.dependencies.list(orgId, { projectId, q: term || undefined, vulnerable: only === 'vulnerable' ? 'true' : undefined, direct: only === 'direct' ? 'true' : undefined, page: pageParam, pageSize: 40, sort: 'vulnerabilities', order: 'desc' }),
    initialPageParam: 1,
    getNextPageParam: (l) => (l.page * l.pageSize < l.total ? l.page + 1 : undefined),
    placeholderData: keepPreviousData,
    enabled: !!orgId,
  });
  const total = q.data?.pages[0]?.total;
  const filtered = !!term || only !== 'all';
  return (
    <ListScreen
      q={q}
      keyOf={(d) => d.id}
      head={
        <>
          {head}
          <View style={{ padding: 16, gap: 12, width: '100%', maxWidth: 1080, alignSelf: 'center' }}>
            <Input label="Search packages" value={text} onChangeText={setText} autoCapitalize="none" autoCorrect={false} returnKeyType="search" clearButtonMode="while-editing" />
            <Chips label="Filter dependencies" value={only} onChange={setOnly} options={[{ key: 'all', label: 'All' }, { key: 'vulnerable', label: 'With findings' }, { key: 'direct', label: 'Direct only' }]} />
            {total !== undefined ? <Text v="small" tone="textMuted">{total.toLocaleString()} {total === 1 ? 'package' : 'packages'}</Text> : null}
          </View>
        </>
      }
      empty={filtered ? <Empty title="Nothing matches" body="No package matches this search and filter." action={{ title: 'Clear filters', onPress: () => { setText(''); setOnly('all'); } }} /> : <Empty title="No dependencies yet" body="Link a GitHub repository on the website to scan it, or register a dependency there." />}
      render={(d) => {
        const g = gapText(d.installedVersion, d.latestVersion);
        return (
          <Row
            mono
            title={d.name}
            sub={`${d.installedVersion ?? 'unpinned'}${g ? `, ${g}` : ''}${projectId ? '' : `, in ${d.projectName}`}`}
            right={d.maxSeverity ? <SeverityBadge severity={d.maxSeverity} /> : d.deprecated ? <Badge label="Deprecated" fg={t.status.degraded.fg} bg={t.status.degraded.bg} /> : undefined}
            onPress={() => router.push(`/dependency/${d.id}`)}
          />
        );
      }}
    />
  );
}
