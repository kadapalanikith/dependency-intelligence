'use client';

import { useQuery } from '@tanstack/react-query';
import { Dialog as D } from 'radix-ui';
import { Search } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useMemo, useState } from 'react';
import { cn } from '@/components/ui';
import { api, useOrg } from '@/lib/session';

interface Item { id: string; group: string; label: string; sub?: string; href: string; mono?: boolean }

/** Ctrl/⌘ K: jump to any page, project, service or package. Implements the ARIA combobox pattern. */
export function CommandPalette({ pages, open, onOpenChange }: { pages: { href: string; label: string }[]; open: boolean; onOpenChange: (o: boolean) => void }) {
  const { orgId } = useOrg();
  const router = useRouter();
  const listId = useId();
  const [q, setQ] = useState('');
  const [term, setTerm] = useState('');
  const [at, setAt] = useState(0);
  useEffect(() => {
    const t = setTimeout(() => setTerm(q.trim()), 200);
    return () => clearTimeout(t);
  }, [q]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        onOpenChange(!open);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onOpenChange]);
  useEffect(() => {
    if (!open) setQ('');
  }, [open]);

  const projects = useQuery({ queryKey: ['projects', orgId], queryFn: () => api.projects.list(orgId), enabled: open });
  const services = useQuery({ queryKey: ['services', orgId], queryFn: () => api.services.list(orgId), enabled: open });
  const deps = useQuery({ queryKey: ['palette-deps', orgId, term], queryFn: () => api.dependencies.list(orgId, { q: term, pageSize: 6 }), enabled: open && term.length > 1 });

  const items = useMemo<Item[]>(() => {
    const n = q.trim().toLowerCase();
    const hit = (s: string) => !n || s.toLowerCase().includes(n);
    return [
      ...pages.filter((p) => hit(p.label)).map((p) => ({ id: p.href, group: 'Go to', label: p.label, href: p.href })),
      ...(projects.data ?? []).filter((p) => hit(p.name)).slice(0, 5).map((p) => ({ id: p.id, group: 'Projects', label: p.name, href: `/dashboard/projects/${p.id}` })),
      ...(services.data ?? []).filter((s) => hit(s.name)).slice(0, 5).map((s) => ({ id: s.id, group: 'Services', label: s.name, sub: s.projectName, href: `/dashboard/monitoring?service=${s.id}` })),
      ...(n.length > 1 ? (deps.data?.items ?? []).map((d) => ({ id: d.id, group: 'Packages', label: d.name, sub: `${d.installedVersion ?? 'unpinned'} in ${d.projectName}`, href: `/dashboard/dependencies/${d.id}`, mono: true })) : []),
    ];
  }, [q, pages, projects.data, services.data, deps.data]);
  useEffect(() => setAt(0), [q]);
  const current = Math.min(at, items.length - 1);
  useEffect(() => {
    if (open) document.getElementById(`${listId}-${current}`)?.scrollIntoView({ block: 'nearest' });
  }, [current, open, listId]);
  const go = (i?: Item) => {
    if (!i) return;
    onOpenChange(false);
    router.push(i.href);
  };

  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-50 bg-[#04252B]/60" />
        <D.Content className="rise fixed inset-x-0 top-[max(16px,12vh)] z-50 mx-auto w-[min(calc(100vw-32px),600px)] overflow-hidden rounded-lg border border-line bg-raised shadow-2xl">
          <D.Title className="sr-only">Search and jump</D.Title>
          <D.Description className="sr-only">Type to find a page, project, service or package.</D.Description>
          <div className="flex items-center gap-3 border-b border-line px-4">
            <Search className="h-4 w-4 text-subtle" aria-hidden />
            <input
              autoFocus
              role="combobox"
              aria-expanded
              aria-controls={listId}
              aria-activedescendant={items.length ? `${listId}-${current}` : undefined}
              aria-label="Search pages, projects, services and packages"
              placeholder="Find a page, project, service or package"
              className="h-13 w-full bg-transparent py-4 text-[15px] outline-none placeholder:text-subtle"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setAt(Math.min(current + 1, items.length - 1));
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setAt(Math.max(current - 1, 0));
                } else if (e.key === 'Enter') go(items[current]);
              }}
            />
          </div>
          <ul id={listId} role="listbox" aria-label="Results" className="max-h-[50vh] overflow-y-auto p-2">
            {items.map((i, n) => (
              <li key={`${i.group}-${i.id}`} role="presentation">
                {n === 0 || items[n - 1]!.group !== i.group ? <p className="px-3 pb-1 pt-3 text-xs text-subtle first:pt-1">{i.group}</p> : null}
                <div id={`${listId}-${n}`} role="option" aria-selected={n === current} onMouseMove={() => setAt(n)} onClick={() => go(i)} className={cn('flex cursor-pointer items-baseline justify-between gap-4 rounded-md px-3 py-2', n === current && 'bg-accent-soft')}>
                  <span className={cn('truncate', i.mono ? 'font-mono text-[13px]' : 'text-sm')}>{i.label}</span>
                  {i.sub ? <span className="shrink-0 text-xs text-muted">{i.sub}</span> : null}
                </div>
              </li>
            ))}
            {items.length === 0 ? <li className="px-3 py-8 text-center text-[13px] text-muted">{deps.isFetching ? 'Searching…' : `Nothing matches “${q}”.`}</li> : null}
          </ul>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
