'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Activity, BarChart3, Bell, Boxes, Building2, FolderKanban, LayoutDashboard, LogOut, Menu, Settings, ShieldAlert, Siren, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Logo } from '@/components/logo';
import { Button, cn, Field, FormError, Input, Select, ThemeToggle, timeAgo } from '@/components/ui';
import { api, errorMessage, OrgProvider, useOrg, useSession } from '@/lib/session';

const NAV = [
  { href: '/dashboard', label: 'Overview', icon: LayoutDashboard },
  { href: '/dashboard/projects', label: 'Projects', icon: FolderKanban },
  { href: '/dashboard/dependencies', label: 'Dependencies', icon: Boxes },
  { href: '/dashboard/vulnerabilities', label: 'Vulnerabilities', icon: ShieldAlert },
  { href: '/dashboard/monitoring', label: 'Monitoring', icon: Activity },
  { href: '/dashboard/incidents', label: 'Incidents', icon: Siren },
  { href: '/dashboard/analytics', label: 'Analytics', icon: BarChart3 },
  { href: '/dashboard/organizations', label: 'Organization', icon: Building2 },
  { href: '/dashboard/settings', label: 'Settings', icon: Settings },
];

export function DashboardShell({ children }: { children: React.ReactNode }) {
  const { status } = useSession();
  const router = useRouter();
  const path = usePathname();
  useEffect(() => {
    if (status === 'anonymous') router.replace(`/login?next=${encodeURIComponent(path)}`);
  }, [status, router, path]);
  if (status !== 'authenticated') {
    return (
      <div className="flex min-h-screen items-center justify-center" aria-busy="true">
        <div className="skeleton h-6 w-40" />
      </div>
    );
  }
  return (
    <OrgProvider>
      <Frame>{children}</Frame>
    </OrgProvider>
  );
}

function Frame({ children }: { children: React.ReactNode }) {
  const { orgs, org, loading } = useOrg();
  const [mobileNav, setMobileNav] = useState(false);
  const path = usePathname();
  useEffect(() => setMobileNav(false), [path]);

  if (loading) return <div className="flex min-h-screen items-center justify-center"><div className="skeleton h-6 w-40" /></div>;
  if (!orgs.length || !org) return <Onboarding />;

  return (
    <div className="flex min-h-screen">
      <aside className={cn('fixed inset-y-0 left-0 z-40 flex w-56 flex-col border-r border-line bg-surface transition-transform lg:translate-x-0', mobileNav ? 'translate-x-0' : '-translate-x-full')}>
        <div className="flex h-12 items-center justify-between border-b border-line px-4">
          <Link href="/dashboard" aria-label="Dashboard home">
            <Logo />
          </Link>
          <button className="lg:hidden" aria-label="Close navigation" onClick={() => setMobileNav(false)}>
            <X className="h-4 w-4" />
          </button>
        </div>
        <OrgSwitcher />
        <nav aria-label="Dashboard" className="flex-1 space-y-0.5 overflow-y-auto px-2 py-2">
          {NAV.map((n) => {
            const active = n.href === '/dashboard' ? path === n.href : path.startsWith(n.href);
            return (
              <Link key={n.href} href={n.href} aria-current={active ? 'page' : undefined} className={cn('flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-[13px] text-muted hover:bg-sunken hover:text-fg', active && 'bg-accent-soft font-medium text-accent hover:bg-accent-soft hover:text-accent')}>
                <n.icon className="h-4 w-4" aria-hidden />
                {n.label}
              </Link>
            );
          })}
        </nav>
        <UserFooter />
      </aside>
      {mobileNav ? <div className="fixed inset-0 z-30 bg-black/30 lg:hidden" onClick={() => setMobileNav(false)} aria-hidden /> : null}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-56">
        <header className="sticky top-0 z-20 flex h-12 items-center justify-between gap-2 border-b border-line bg-bg/90 px-4 backdrop-blur">
          <button className="lg:hidden" aria-label="Open navigation" onClick={() => setMobileNav(true)}>
            <Menu className="h-5 w-5" />
          </button>
          <div className="min-w-0 truncate text-[13px] text-muted">{org.name}</div>
          <div className="flex items-center gap-1">
            <NotificationBell />
            <ThemeToggle />
          </div>
        </header>
        <main id="main" className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-5 lg:px-6">
          {children}
        </main>
      </div>
    </div>
  );
}

function OrgSwitcher() {
  const { orgs, org, select } = useOrg();
  const qc = useQueryClient();
  return (
    <div className="border-b border-line px-3 py-2.5">
      <label htmlFor="org-switch" className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-subtle">
        Organization
      </label>
      <Select
        id="org-switch"
        value={org?.id}
        onChange={(e) => {
          select(e.target.value);
          void qc.invalidateQueries();
        }}
      >
        {orgs.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </Select>
    </div>
  );
}

function UserFooter() {
  const { user, signOut } = useSession();
  const router = useRouter();
  return (
    <div className="flex items-center justify-between gap-2 border-t border-line px-3 py-2.5">
      <div className="min-w-0">
        <div className="truncate text-[13px] font-medium">{user?.name}</div>
        <div className="truncate text-xs text-subtle">{user?.email}</div>
      </div>
      <Button
        variant="ghost"
        size="icon"
        aria-label="Sign out"
        onClick={async () => {
          await signOut();
          router.replace('/login');
        }}
      >
        <LogOut className="h-4 w-4" />
      </Button>
    </div>
  );
}

function Onboarding() {
  const { refetch, select } = useOrg();
  const [error, setError] = useState<string | null>(null);
  const create = useMutation({
    mutationFn: (name: string) => api.organizations.create({ name }),
    onSuccess: (o) => {
      select(o.id);
      refetch();
    },
    onError: (e) => setError(errorMessage(e)),
  });
  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-md rounded-lg border border-line bg-surface p-6">
        <Logo />
        <h1 className="mt-5 text-lg font-semibold">Create your organization</h1>
        <p className="mt-1 text-[13px] text-muted">Organizations hold your projects, dependencies and services. You can invite teammates next. If you were invited, open the link from your invitation email instead.</p>
        <form
          className="mt-5 space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            const name = String(new FormData(e.currentTarget).get('name') ?? '').trim();
            if (name.length < 2) return setError('Name must be at least 2 characters');
            create.mutate(name);
          }}
        >
          <FormError message={error} />
          <Field label="Organization name" htmlFor="org-name">
            <Input id="org-name" name="name" placeholder="Acme Inc." autoFocus />
          </Field>
          <Button type="submit" disabled={create.isPending}>
            {create.isPending ? 'Creating…' : 'Create organization'}
          </Button>
        </form>
      </div>
    </div>
  );
}

/** Polls unread notifications; raises a browser notification for new ones when permitted. */
function NotificationBell() {
  const { orgId } = useOrg();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const seen = useRef<Set<string> | null>(null);
  const q = useQuery({ queryKey: ['notifications', orgId], queryFn: () => api.notifications.list(orgId, { pageSize: 15 }), refetchInterval: 30_000 });

  useEffect(() => {
    const items = q.data?.items ?? [];
    if (!seen.current) {
      seen.current = new Set(items.map((i) => i.id));
      return;
    }
    for (const n of items) {
      if (seen.current.has(n.id)) continue;
      seen.current.add(n.id);
      if (!n.readAt && typeof Notification !== 'undefined' && Notification.permission === 'granted' && document.visibilityState !== 'visible') {
        new Notification(n.title, { body: n.body, tag: n.id });
      }
    }
  }, [q.data]);

  const unread = (q.data as { unread?: number } | undefined)?.unread ?? 0;
  return (
    <div className="relative">
      <Button variant="ghost" size="icon" aria-label={`Notifications${unread ? ` (${unread} unread)` : ''}`} aria-expanded={open} onClick={() => setOpen(!open)}>
        <Bell className="h-4 w-4" />
        {unread ? <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-down" aria-hidden /> : null}
      </Button>
      {open ? (
        <div className="absolute right-0 top-10 z-50 w-[min(92vw,380px)] rounded-lg border border-line bg-raised shadow-xl">
          <div className="flex items-center justify-between border-b border-line px-3 py-2">
            <span className="text-[13px] font-semibold">Notifications</span>
            <button
              className="text-xs text-accent hover:underline"
              onClick={async () => {
                await api.notifications.markAllRead(orgId);
                void qc.invalidateQueries({ queryKey: ['notifications', orgId] });
              }}
            >
              Mark all read
            </button>
          </div>
          <ul className="max-h-96 overflow-y-auto">
            {(q.data?.items ?? []).length === 0 ? <li className="px-3 py-6 text-center text-[13px] text-muted">No notifications yet.</li> : null}
            {(q.data?.items ?? []).map((n) => (
              <li key={n.id} className="border-b border-line last:border-0">
                <Link
                  href={n.link ?? '/dashboard/incidents'}
                  className="block px-3 py-2 hover:bg-sunken"
                  onClick={() => {
                    setOpen(false);
                    if (!n.readAt) void api.notifications.markRead(orgId, n.id).then(() => qc.invalidateQueries({ queryKey: ['notifications', orgId] }));
                  }}
                >
                  <div className="flex items-start gap-2">
                    {!n.readAt ? <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" aria-label="Unread" /> : <span className="w-1.5" />}
                    <div className="min-w-0">
                      <p className="text-[13px] font-medium">{n.title}</p>
                      <p className="line-clamp-2 text-xs text-muted">{n.body}</p>
                      <p className="mt-0.5 text-[11px] text-subtle">{timeAgo(n.createdAt)}</p>
                    </div>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
