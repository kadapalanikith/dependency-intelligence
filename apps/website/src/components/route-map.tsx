import Link from 'next/link';
import { cn } from './styles';

export interface RouteNode {
  id: string;
  label: string;
  sub?: string;
  href?: string;
  mono?: boolean;
}

/**
 * Impact route: one origin, routed orthogonally to everything it reaches. Plain HTML so it wraps,
 * prints, zooms and reads in order for assistive technology.
 */
export function RouteMap({ origin, stops, empty }: { origin: RouteNode & { icon?: React.ReactNode }; stops: RouteNode[]; empty: string }) {
  return (
    <div className="grid items-center gap-y-0 sm:grid-cols-[minmax(160px,260px)_minmax(0,1fr)]">
      <div className="rounded-md border-2 border-accent bg-surface px-4 py-3">
        <div className="flex items-center gap-2">
          {origin.icon}
          <p className={cn('min-w-0 font-semibold [overflow-wrap:anywhere]', origin.mono ? 'font-mono text-[13px]' : 'text-sm')}>{origin.label}</p>
        </div>
        {origin.sub ? <p className="mt-1 text-xs text-muted">{origin.sub}</p> : null}
      </div>
      {stops.length ? (
        <ul className="relative ml-6 pt-3 sm:ml-0 sm:pl-10 sm:pt-0">
          <span className="absolute left-0 top-1/2 hidden h-0.5 w-5 -translate-y-px bg-accent sm:block" aria-hidden />
          {stops.map((s, i) => (
            <li key={s.id} className="relative py-1 pl-6 sm:pl-5">
              {/* trunk: spans from first to last stop */}
              <span className={cn('absolute left-0 w-0.5 bg-accent sm:-left-5', i === 0 ? '-top-3 sm:top-1/2' : 'top-0', i === stops.length - 1 ? 'bottom-1/2' : 'bottom-0', stops.length === 1 && 'sm:hidden')} aria-hidden />
              <span className="absolute left-0 top-1/2 h-0.5 w-6 -translate-y-px bg-accent sm:-left-5 sm:w-10" aria-hidden />
              <div className="relative flex flex-wrap items-baseline justify-between gap-x-4 rounded-md border border-line-strong bg-surface px-3.5 py-2.5">
                {s.href ? <Link href={s.href} className="text-sm font-semibold underline-offset-2 hover:underline">{s.label}</Link> : <span className="text-sm font-semibold">{s.label}</span>}
                {s.sub ? <span className={cn('text-xs text-muted [overflow-wrap:anywhere]', s.mono && 'font-mono')}>{s.sub}</span> : null}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="pt-4 text-[13px] text-muted sm:pl-8 sm:pt-0">{empty}</p>
      )}
    </div>
  );
}
