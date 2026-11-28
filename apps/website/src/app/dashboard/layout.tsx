import type { Metadata } from 'next';
import { Providers } from '@/components/providers';
import { DashboardShell } from './shell';

export const metadata: Metadata = { title: { default: 'Dashboard', template: '%s · Dependency Intelligence' }, robots: { index: false, follow: false } };

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <Providers>
      <DashboardShell>{children}</DashboardShell>
    </Providers>
  );
}
