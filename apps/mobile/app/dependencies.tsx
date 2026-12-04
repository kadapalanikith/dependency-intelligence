import { useLocalSearchParams } from 'expo-router';
import { DependencyList } from '@/dependency-list';
import { Band, Text } from '@/ui';

export default function Dependencies() {
  const { projectId, project } = useLocalSearchParams<{ projectId?: string; project?: string }>();
  return <DependencyList projectId={projectId} head={<Band><Text v="title">{project ?? 'Dependencies'}</Text></Band>} />;
}
