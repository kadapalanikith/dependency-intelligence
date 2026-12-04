'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Activity, BarChart3, Bell, Boxes, Building2, FolderKanban, LayoutDashboard, LogOut, Menu, Search, Settings, ShieldAlert, Siren, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Dialog as D, Popover } from 'radix-ui';
import { useCallback, useEffect, useRef, useState } from 'react';
import { SEVERITIES } from '@di/shared-types';
import { Logo } from '@/components/logo';
import { Button, cn, ConfirmProvider, ErrorState, Field, FormError, Input, Select, ThemeToggle, timeAgo } from '@/components/ui';
import { api, errorMessage, OrgProvider, useOrg, useSession } from '@/lib/session';
import { CommandPalette } from './command-palette';

/** Grouped by the question being asked: what do we have, what is wrong, how are we doing. */
const GROUPS = [
  { label: null, items: [{ href: '/dashboard', label: 'Overview', icon: LayoutDashboard }] },
  {
    label: 'Inventory',
    items: [
      { href: '/dashboard/projects', label: 'Projects', icon: FolderKanban },
      { href: '/dashboard/dependencies', label: 'Dependencies', icon: Boxes },
    ],
  },
  {
    label: 'Signals',
    items: [
      { href: '/dashboard/vulnerabilities', label: 'Vulnerabilities', icon: ShieldAlert },
      { href: '/dashboard/monitoring', label: 'Monitoring', icon: Activity },
      { href: '/dashboard/incidents', label: 'Incidents', icon: Siren },
      { href: '/dashboard/analytics', label: 'Analytics', icon: BarChart3 },
    ],
  },
  {
    label: 'Workspace',
    items: [
      { href: '/dashboard/organizations', label: 'Organization', icon: Building2 },
      { href: '/dashboard/settings', label: 'Settings', icon: Settings },
    ],
  },
];
const PAGES = GROUPS.flatMap((g) => g.items.map(({ href, label }) => ({ href, label })));

export function DashboardShell({ children }: { children: React.ReactNode }) {
  const { status } = useSession();
  const router = useRouter();
  const path = usePathname();
  useEffect(() => {
    if (status === 'anonymous') router.replace(`/login?next=${encodeURIComponent(path)}`);
  }, [status, router, path]);
  if (status !== 'authenticated') {
    return (
      <Booting />
    );
  }
  return (
    <OrgProvider>
      <ConfirmProvider>
        <Frame>{children}</Frame>
      </ConfirmProvider>
    </OrgProvider>
  );
}

/** Same petrol frame as the loaded app, so signing in never flashes a blank page. */
function Booting() {
  return (
    <div className="flex min-h-screen" role="status" aria-busy="true" aria-label="Loading workspace">
      <div className="stage hidden w-60 p-5 lg:block">
        <Logo />
      </div>
      <div className="flex-1">
        <div className="stage h-44" />
      </div>
    </div>
  );
}

function Frame({ children }: { children: React.ReactNode }) {
  const { orgs, org, loading, error, refetch } = useOrg();
  const [mobileNav, setMobileNav] = useState(false);
  const [palette, setPalette] = useState(false);
  const path = usePathname();
  useEffect(() => setMobileNav(false), [path]);
  const onPalette = useCallback((o: boolean) => setPalette(o), []);

  if (loading) return <Booting />;
  if (error) return <div className="flex min-h-screen items-center justify-center"><ErrorState error={error} retry={refetch} /></div>;
  if (!orgs.length || !org) return <Onboarding />;

  return (
    <div className="flex min-h-screen">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-50 focus:rounded-md focus:bg-surface focus:px-3 focus:py-2">
        Skip to content
      </a>
      <aside className="stage fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-line lg:flex">
        <Rail />
      </aside>
      <D.Root open={mobileNav} onOpenChange={setMobileNav}>
        <D.Portal>
          <D.Overlay className="fixed inset-0 z-40 bg-[#04252B]/60 lg:hidden" />
          <D.Content className="stage fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col border-r border-line lg:hidden" aria-describedby={undefined}>
            <D.Title className="sr-only">Navigation</D.Title>
            <D.Close asChild>
              <Button variant="ghost" size="icon" aria-label="Close navigation" className="absolute right-2 top-2.5 z-10">
                <X className="h-5 w-5" />
              </Button>
            </D.Close>
            <Rail mobile />
          </D.Content>
        </D.Portal>
      </D.Root>
      <div className="flex min-w-0 flex-1 flex-col lg:pl-60">
        <header className="stage sticky top-0 z-20 flex h-14 items-center gap-2 px-4 lg:px-8">
          <Button variant="ghost" size="icon" className="-ml-2 lg:hidden" aria-label="Open navigation" onClick={() => setMobileNav(true)}>
            <Menu className="h-5 w-5" />
          </Button>
          <button type="button" onClick={() => setPalette(true)} className="flex h-9 min-w-0 flex-1 items-center gap-2.5 rounded-md border border-line bg-sunken px-3 text-left text-[13px] text-muted transition-colors hover:border-line-strong hover:text-fg sm:max-w-md">
            <Search className="h-4 w-4 shrink-0" aria-hidden />
            <span className="truncate">Find anything</span>
            <kbd className="ml-auto hidden font-mono text-xs text-subtle sm:inline">Ctrl K</kbd>
          </button>
          <div className="ml-auto flex items-center gap-1">
            <NotificationBell />
            <ThemeToggle />
          </div>
        </header>
        <main id="main" tabIndex={-1} className="w-full flex-1 px-4 pb-12 outline-none lg:px-8">
          {children}
        </main>
      </div>
      <CommandPalette pages={PAGES} open={palette} onOpenChange={onPalette} />
    </div>
  );
}

function Rail({ mobile }: { mobile?: boolean }) {
  const { orgId } = useOrg();
  const path = usePathname();
  // Shares the Overview cache; the rail shows what is open without a page visit.
  const o = useQuery({ queryKey: ['overview', orgId], queryFn: () => api.organizations.overview(orgId), refetchInterval: 60_000 }).data;
  const counts: Record<string, number | undefined> = o
    ? {
        '/dashboard/vulnerabilities': SEVERITIES.reduce((t, k) => t + o.vulnerabilitiesBySeverity[k], 0),
        '/dashboard/monitoring': o.servicesByStatus.CONFIRMED_OUTAGE + o.servicesByStatus.SUSPECTED_OUTAGE + o.servicesByStatus.DEGRADED,
        '/dashboard/incidents': o.openIncidents,
      }
    : {};
  return (
    <>
      <div className="flex h-14 shrink-0 items-center px-5">
        <Link href="/dashboard" aria-label="Dashboard home">
          <Logo />
        </Link>
      </div>
      <OrgSwitcher id={mobile ? 'org-switch-m' : 'org-switch'} />
      <nav aria-label="Dashboard" className="flex-1 overflow-y-auto px-3 pb-4">
        {GROUPS.map((g) => (
          <div key={g.label ?? 'top'} className="mt-4 first:mt-1">
            {g.label ? <p className="px-2 pb-1 text-xs text-subtle">{g.label}</p> : null}
            {g.items.map((n) => {
              const active = n.href === '/dashboard' ? path === n.href : path.startsWith(n.href);
              const count = counts[n.href];
              return (
                <Link key={n.href} href={n.href} aria-current={active ? 'page' : undefined} className={cn('flex h-9 items-center gap-3 rounded-md px-2 text-[13.5px] text-muted transition-colors hover:bg-surface hover:text-fg', active && 'bg-accent-soft font-semibold text-fg hover:bg-accent-soft')}>
                  <n.icon className={cn('h-4 w-4 shrink-0', active && 'text-accent')} aria-hidden />
                  {n.label}
                  {count ? <span className="tabular ml-auto text-xs text-fg" aria-hidden>{count}</span> : null}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>
      <UserFooter />
    </>
  );
}

function OrgSwitcher({ id }: { id: string }) {
  const { orgs, org, select } = useOrg();
  const qc = useQueryClient();
  return (
    <div className="px-3 pb-3 pt-1">
      <label htmlFor={id} className="sr-only">
        Organization
      </label>
      <Select
        id={id}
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
    <div className="flex items-center justify-between gap-2 border-t border-line px-5 py-3">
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
    <div className="grid min-h-screen lg:grid-cols-[2fr_3fr]">
      <div className="stage p-6 lg:p-10">
        <Logo />
      </div>
      <div className="flex items-center px-6 py-12 lg:px-16">
      <div className="w-full max-w-md">
        <h1 className="display text-[26px]">Create your organization</h1>
        <p className="mt-2 text-sm text-muted">Organizations hold your projects, dependencies and services. You can invite teammates next. If you were invited, open the link from your invitation email instead.</p>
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
            <Input id="org-name" name="name" placeholder="Northwind Payments" autoFocus />
          </Field>
          <Button type="submit" disabled={create.isPending}>
            {create.isPending ? 'Creating…' : 'Create organization'}
          </Button>
        </form>
      </div>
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
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
      <Button variant="ghost" size="icon" className="relative" aria-label={`Notifications${unread ? ` (${unread} unread)` : ''}`}>
        <Bell className="h-4 w-4" />
        {unread ? <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-accent" aria-hidden /> : null}
      </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={8} collisionPadding={16} aria-label="Notifications" className="rise z-50 w-[min(calc(100vw-32px),400px)] overflow-hidden rounded-lg border border-line bg-raised shadow-2xl">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <span className="display text-[15px]">Notifications</span>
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
            {q.isError ? <li className="px-3 py-6 text-center text-[13px] text-muted">Couldn’t load notifications.</li> : q.isLoading ? <li className="px-3 py-6 text-center text-[13px] text-muted">Loading…</li> : (q.data?.items ?? []).length === 0 ? <li className="px-3 py-6 text-center text-[13px] text-muted">No notifications yet.</li> : null}
            {(q.data?.items ?? []).map((n) => (
              <li key={n.id} className="border-b border-line last:border-0">
                <Link
                  href={n.link ?? '/dashboard/incidents'}
                  className="block px-4 py-3 transition-colors hover:bg-sunken"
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
      </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
