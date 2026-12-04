'use client';

import type { IncidentDto } from '@di/shared-types';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { cn, duration } from '@/components/ui';

const DAY = 864e5;
const TONE = { OPEN: 'bg-down', MONITORING: 'bg-warn', RESOLVED: 'bg-subtle' } as const;

/** Incidents as spans on a true time scale: overlap and duration are visible at a glance. */
export function IncidentLanes({ items }: { items: IncidentDto[] }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);
  const lanes = [...items].sort((a, b) => Date.parse(b.openedAt) - Date.parse(a.openedAt)).slice(0, 8);
  if (!lanes.length) return null;
  const oldest = Math.min(...lanes.map((i) => Date.parse(i.openedAt)));
  const span = [1, 3, 7, 14, 30, 90].map((d) => d * DAY).find((s) => now - oldest < s * 0.97) ?? 90 * DAY;
  const start = now - span;
  const pct = (t: number) => Math.max(0, Math.min(100, ((t - start) / span) * 100));
  const ticks = [0, 0.25, 0.5, 0.75].map((f) => ({ f, t: new Date(start + span * f) }));
  const row = 'sm:grid-cols-[minmax(0,240px)_minmax(0,1fr)_88px]';
  return (
    <div className="mt-6" role="group" aria-label="Incident timeline">
      <div className={cn('grid gap-x-4 text-xs text-muted', row)} aria-hidden>
        <span className="max-sm:hidden" />
        <span className="relative block h-5">
          {ticks.map(({ f, t }) => (
            <span key={f} className={cn('absolute whitespace-nowrap', f % 0.5 && 'max-sm:hidden')} style={{ left: `${f * 100}%` }}>
              {span <= DAY ? t.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : t.toLocaleDateString([], { month: 'short', day: 'numeric' })}
            </span>
          ))}
          <span className="absolute right-0 font-semibold text-fg">Now</span>
        </span>
      </div>
      <ul>
        {lanes.map((i) => {
          const a = pct(Date.parse(i.openedAt));
          const b = pct(i.resolvedAt ? Date.parse(i.resolvedAt) : now);
          return (
            <li key={i.id}>
              <Link href={`/dashboard/incidents/${i.id}`} className={cn('group grid items-center gap-x-4 rounded-sm py-1.5 hover:bg-surface', row)}>
                <span className="flex min-w-0 justify-between gap-3 text-[13px]">
                  <span className="truncate font-medium group-hover:underline">{i.title}</span>
                  <span className="shrink-0 text-xs text-muted sm:hidden">{duration(i.openedAt, i.resolvedAt)}</span>
                </span>
                <span className="relative block h-4 border-b border-line">
                  <span className={cn('absolute top-0.5 h-3 rounded-sm', TONE[i.status])} style={{ left: `min(${a}%, calc(100% - 6px))`, width: `max(6px, ${b - a}%)` }} />
                </span>
                <span className="text-xs text-muted max-sm:hidden">{i.resolvedAt ? '' : 'open '}{duration(i.openedAt, i.resolvedAt)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
