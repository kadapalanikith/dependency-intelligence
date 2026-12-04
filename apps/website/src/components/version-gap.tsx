import { versionGap } from '@di/shared-types';
import { cn } from './styles';

export function VersionGap({ installed, latest }: { installed: string | null; latest: string | null }) {
  const gap = versionGap(installed, latest);
  if (!gap) return null;
  if (gap === 'current') return <span className="block whitespace-nowrap text-xs text-muted">up to date</span>;
  return <span className={cn('block whitespace-nowrap text-xs', gap.part === 'major' ? 'font-medium text-warn' : 'text-muted')}>{gap.by} {gap.part} behind</span>;
}
