import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { SEVERITIES, titleCase, type Severity } from '@di/shared-types';
import { api, useSession } from '@/session';
import { Badge, Band, Chips, Empty, ListScreen, plural, Row, SeverityBadge, Text, useTheme } from '@/ui';

export default function Vulnerabilities() {
  const t = useTheme();
  const { orgId } = useSession();
  const [severity, setSeverity] = useState<'' | Severity>('');
  const ov = useQuery({ queryKey: ['overview', orgId], queryFn: () => api.organizations.overview(orgId), enabled: !!orgId });
  const q = useInfiniteQuery({
    queryKey: ['vulns-m', orgId, severity],
    queryFn: ({ pageParam }) => api.vulnerabilities.list(orgId, { severity: severity || undefined, page: pageParam, pageSize: 40 }),
    initialPageParam: 1,
    getNextPageParam: (l) => (l.page * l.pageSize < l.total ? l.page + 1 : undefined),
    placeholderData: keepPreviousData,
    enabled: !!orgId,
  });
  const by = ov.data?.vulnerabilitiesBySeverity;
  const urgent = by ? by.CRITICAL + by.HIGH : 0;
  return (
    <ListScreen
      q={q}
      keyOf={(f) => `${f.advisory.id}-${f.dependencyId}`}
      head={
        <>
          <Band>
            <Text v="title">{!by ? 'Vulnerabilities' : urgent ? `${plural(urgent, 'finding')} rated high or critical` : 'No finding is rated high or critical'}</Text>
            <Text v="small" tone="textMuted" style={{ marginTop: 4 }}>Severity comes from the advisory source. Matching uses installed versions; it does not show that the vulnerable code runs.</Text>
          </Band>
          <View style={{ paddingLeft: 16, paddingVertical: 14, width: '100%', maxWidth: 1080, alignSelf: 'center' }}>
            <Chips label="Severity" value={severity} onChange={setSeverity} options={[{ key: '', label: 'All' }, ...SEVERITIES.map((k) => ({ key: k, label: by ? `${titleCase(k)} ${by[k]}` : titleCase(k) }))]} />
          </View>
        </>
      }
      empty={severity ? <Empty title={`No ${severity.toLowerCase()} findings`} action={{ title: 'Show all', onPress: () => setSeverity('') }} /> : <Empty clear title="No open findings" body="No known advisory affects your installed versions." />}
      render={(f) => (
        <Row
          mono
          title={`${f.packageName}@${f.installedVersion}`}
          sub={`${f.advisory.sourceId} in ${f.projectName}\n${f.patchedVersions[0] ? `Fixed in ${f.patchedVersions[0]}` : 'No fixed version published'}`}
          right={f.advisory.malicious ? <Badge label="Malicious" fg={t.status.outage.fg} bg={t.status.outage.bg} /> : <SeverityBadge severity={f.advisory.severity} />}
          onPress={() => router.push(`/advisory/${f.advisory.id}`)}
        />
      )}
    />
  );
}
