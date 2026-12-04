'use client';

export { buttonClass, cn } from './styles';

import type { VariantProps } from 'class-variance-authority';
import { AlertTriangle, ArrowDown, ArrowUp, ChevronDown, ChevronLeft, ChevronRight, ChevronsUpDown, Moon, Rows3, Rows4, Search, Sun, X } from 'lucide-react';
import Link from 'next/link';
import { Dialog as D } from 'radix-ui';
import { createContext, forwardRef, useCallback, useContext, useEffect, useState } from 'react';
import { SeverityGlyph, StatusGlyph } from './glyphs';
import { buttonClass, cn } from './styles';
import type { HealthStatus, Severity } from '@di/shared-types';
import { duration, titleCase } from '@di/shared-types';

// ---------------------------------------------------------------- buttons & inputs

const button = buttonClass;
export type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof button>;
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(({ className, variant, size, ...p }, ref) => (
  <button ref={ref} className={cn(button({ variant, size }), className)} {...p} />
));
Button.displayName = 'Button';

const field = 'h-9 w-full rounded-md border border-line-strong bg-surface px-2.5 text-sm text-fg transition-colors placeholder:text-subtle hover:border-subtle focus-visible:border-accent focus-visible:outline-2 focus-visible:outline-offset-0 disabled:cursor-not-allowed disabled:bg-sunken disabled:text-muted';
export const Input = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(({ className, ...p }, ref) => (
  <input ref={ref} className={cn(field, className)} {...p} />
));
Input.displayName = 'Input';

export const Select = forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(({ className, ...p }, ref) => (
  <span className={cn('relative inline-block h-9 w-full', className)}>
    <select ref={ref} className={cn(field, 'h-full appearance-none truncate pr-8 text-[length:inherit]')} {...p} />
    <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-subtle" aria-hidden />
  </span>
));
Select.displayName = 'Select';

export const Textarea = forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...p }, ref) => (
  <textarea ref={ref} className={cn(field, 'h-auto min-h-20 py-2', className)} {...p} />
));
Textarea.displayName = 'Textarea';

export function Field({ label, hint, error, children, htmlFor }: { label: string; hint?: string; error?: string | null; children: React.ReactNode; htmlFor?: string }) {
  return (
    <div className="space-y-1">
      <label htmlFor={htmlFor} className="block text-[13px] font-medium text-fg">
        {label}
      </label>
      {children}
      {error ? <p className="text-xs text-danger">{error}</p> : hint ? <p className="text-xs text-subtle">{hint}</p> : null}
    </div>
  );
}

export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div role="alert" className="flex items-start gap-2 rounded-md border border-down/30 bg-down-bg px-3 py-2 text-[13px] text-down">
      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      {message}
    </div>
  );
}

// ---------------------------------------------------------------- badges

export function Badge({ className, children, title }: { className?: string; children: React.ReactNode; title?: string }) {
  return (
    <span title={title} className={cn('inline-flex h-[22px] items-center gap-1.5 whitespace-nowrap rounded-sm px-1.5 text-xs font-medium', className)}>
      {children}
    </span>
  );
}

const STATUS: Record<HealthStatus, { label: string; cls: string; dot: string }> = {
  HEALTHY: { label: 'Healthy', cls: 'bg-ok-bg text-ok', dot: 'text-ok' },
  DEGRADED: { label: 'Degraded', cls: 'bg-warn-bg text-warn', dot: 'text-warn' },
  SUSPECTED_OUTAGE: { label: 'Suspected outage', cls: 'bg-suspect-bg text-suspect', dot: 'text-suspect' },
  CONFIRMED_OUTAGE: { label: 'Outage', cls: 'bg-down-bg text-down', dot: 'text-down' },
  UNKNOWN: { label: 'Unknown', cls: 'bg-unknown-bg text-unknown', dot: 'text-unknown' },
  MAINTENANCE: { label: 'Maintenance', cls: 'bg-maint-bg text-maint', dot: 'text-maint' },
};
export const statusLabel = (s: HealthStatus) => STATUS[s].label;
export function StatusBadge({ status, title }: { status: HealthStatus; title?: string }) {
  const s = STATUS[status];
  return (
    <Badge className={s.cls} title={title}>
      <StatusGlyph status={status} />
      {s.label}
    </Badge>
  );
}
export const StatusDot = ({ status }: { status: HealthStatus }) => (
  <span role="img" aria-label={STATUS[status].label} className={cn('inline-flex', STATUS[status].dot)}>
    <StatusGlyph status={status} />
  </span>
);
export const statusText = (s: HealthStatus) => STATUS[s].dot;


const SEV: Record<Severity, string> = {
  CRITICAL: 'bg-down-bg text-down',
  HIGH: 'bg-suspect-bg text-suspect',
  MODERATE: 'bg-warn-bg text-warn',
  LOW: 'bg-accent-soft text-accent',
  UNRATED: 'bg-unknown-bg text-unknown',
};
export function SeverityBadge({ severity }: { severity: Severity }) {
  return <Badge className={SEV[severity]} title={severity === 'UNRATED' ? 'The advisory source did not provide a severity' : undefined}><SeverityGlyph severity={severity} />{titleCase(severity)}</Badge>;
}

export const Mono = ({ children, className }: { children: React.ReactNode; className?: string }) => <span className={cn('font-mono text-[12.5px] [font-variant-ligatures:none]', className)}>{children}</span>;

// ---------------------------------------------------------------- layout & states

/**
 * Full-bleed petrol band. `children` renders inside the band (hero visualisation, key figures),
 * `parent` gives detail pages a way back up.
 */
export function PageHeader({ title, description, actions, parent, mono, lead, children }: { title: string; lead?: React.ReactNode; description?: React.ReactNode; actions?: React.ReactNode; parent?: { href: string; label: string }; mono?: boolean; children?: React.ReactNode }) {
  useEffect(() => {
    document.title = `${title} · Dependency Intelligence`;
  }, [title]);
  return (
    <div className="stage -mx-4 mb-6 px-4 pb-6 pt-3 lg:-mx-8 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="min-w-0 max-w-full">
          {parent ? (
            <Link href={parent.href} className="mb-2 inline-flex items-center gap-1 text-[13px] text-muted hover:text-fg">
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden />
              {parent.label}
            </Link>
          ) : null}
          <h1 className={cn('[overflow-wrap:anywhere]', mono ? 'font-mono text-2xl font-semibold tracking-tight' : lead ? 'text-sm text-muted' : 'display text-[26px]')}>{title}</h1>
          {lead ? <div className="display mt-1.5 max-w-3xl text-[26px] lg:text-[32px]">{lead}</div> : null}
          {description ? <div className="mt-2 max-w-3xl text-sm text-muted">{description}</div> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
      {children}
    </div>
  );
}

/** Loading state for detail pages: keeps the band so the layout does not jump. */
export function DetailSkeleton() {
  return (
    <div role="status" aria-busy="true" aria-label="Loading">
      <div className="stage -mx-4 mb-6 space-y-3 px-4 pb-6 pt-3 lg:-mx-8 lg:px-8">
        <Skeleton className="w-24" />
        <Skeleton className="h-8 w-72 max-w-full" />
        <Skeleton className="w-96 max-w-full" />
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <Skeleton className="h-64 lg:col-span-2" />
        <Skeleton className="h-64" />
      </div>
    </div>
  );
}

export function Panel({ title, actions, children, className, flush, note }: { title?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode; className?: string; flush?: boolean; note?: React.ReactNode }) {
  return (
    <section className={cn('min-w-0 overflow-clip rounded-lg border border-line bg-surface', className)}>
      {title ? (
        <header className={cn('flex min-h-12 flex-wrap items-center justify-between gap-2 px-4', note ? 'pb-1 pt-4' : 'pt-3')}>
          <div>
            <h2 className="display text-[15px]">{title}</h2>
            {note ? <p className="text-[13px] text-muted">{note}</p> : null}
          </div>
          {actions}
        </header>
      ) : null}
      <div className={flush ? (title ? 'pt-1' : '') : cn('p-4', title && 'pt-2')}>{children}</div>
    </section>
  );
}

/** One filter row above whatever it scopes. "Clear" appears only while a filter is active. */
export function FilterBar({ children, active, onClear, trailing }: { children: React.ReactNode; active: boolean; onClear: () => void; trailing?: React.ReactNode }) {
  return (
    <div role="search" className="mb-4 flex flex-wrap items-center gap-2 max-sm:grid max-sm:grid-cols-2 max-sm:[&>*]:w-full max-sm:[&>:first-child:nth-last-child(n+4)]:col-span-2">
      {children}
      {active ? (
        <Button variant="ghost" onClick={onClear}>
          <X className="h-3.5 w-3.5" aria-hidden />
          Clear filters
        </Button>
      ) : null}
      {trailing ? <div className="ml-auto flex items-center gap-2 max-sm:!w-auto">{trailing}</div> : null}
    </div>
  );
}

export const SearchInput = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(({ className, ...p }, ref) => (
  <span className={cn('relative inline-block', className)}>
    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" aria-hidden />
    <Input ref={ref} type="search" className="pl-8" {...p} />
  </span>
));
SearchInput.displayName = 'SearchInput';

/** Row density is a personal, persistent preference shared by every data table. */
export function useDensity() {
  const [dense, setDense] = useState(false);
  useEffect(() => {
    try {
      setDense(localStorage.getItem('di-density') === 'dense');
    } catch {
      /* storage unavailable */
    }
  }, []);
  const toggle = () => {
    setDense(!dense);
    try {
      localStorage.setItem('di-density', dense ? 'comfortable' : 'dense');
    } catch {
      /* ignore */
    }
  };
  const control = (
    <Button variant="secondary" size="icon" className="hidden sm:inline-flex" aria-pressed={dense} aria-label="Compact rows" title={dense ? 'Comfortable rows' : 'Compact rows'} onClick={toggle}>
      {dense ? <Rows3 className="h-4 w-4" /> : <Rows4 className="h-4 w-4" />}
    </Button>
  );
  return { dense, control };
}

export const Skeleton = ({ className }: { className?: string }) => <div className={cn('skeleton h-4', className)} aria-hidden />;

export function TableSkeleton({ rows = 6, cols = 5 }: { rows?: number; cols?: number }) {
  return (
    <div className="divide-y divide-line" role="status" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex gap-4 px-4 py-3">
          {Array.from({ length: cols }, (_, j) => (
            <Skeleton key={j} className={j === 0 ? 'w-1/4' : 'w-1/6'} />
          ))}
        </div>
      ))}
    </div>
  );
}

/** Empty states use the route motif: a path with an open terminal waiting for something to connect. */
export function EmptyState({ title, description, action, tone = 'open' }: { title: string; description?: React.ReactNode; action?: React.ReactNode; tone?: 'open' | 'clear' }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      <svg width="112" height="48" viewBox="0 0 112 48" fill="none" aria-hidden className="mb-4 text-line-strong" stroke="currentColor" strokeWidth="2">
        <path d="M8 10h26a8 8 0 0 1 8 8v4a8 8 0 0 0 8 8h14M8 38h24" />
        <path d="M78 30h26" strokeDasharray={tone === 'open' ? '3 5' : undefined} />
        <rect x="3" y="5" width="10" height="10" fill="currentColor" stroke="none" />
        <rect x="3" y="33" width="10" height="10" fill="currentColor" stroke="none" />
        {tone === 'clear' ? <path d="m63 30 5 5 10-11" className="text-ok" stroke="currentColor" strokeWidth="2.6" /> : <rect x="65" y="24" width="12" height="12" className="text-accent" stroke="currentColor" />}
      </svg>
      <p className="text-[15px] font-semibold">{title}</p>
      {description ? <p className="mt-1 max-w-md text-[13px] text-muted">{description}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function ErrorState({ error, retry }: { error: unknown; retry?: () => void }) {
  const msg = error instanceof Error ? error.message : 'The request failed.';
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center" role="alert">
      <svg width="112" height="32" viewBox="0 0 112 32" fill="none" aria-hidden className="mb-4 text-line-strong" stroke="currentColor" strokeWidth="2">
        <path d="M8 16h36M68 16h36" />
        <path d="m49 9 14 14M63 9 49 23" className="text-down" stroke="currentColor" strokeWidth="2.6" />
        <rect x="3" y="11" width="10" height="10" fill="currentColor" stroke="none" />
        <rect x="99" y="11" width="10" height="10" fill="currentColor" stroke="none" />
      </svg>
      <p className="text-[15px] font-semibold">Couldn’t load this data</p>
      <p className="mt-1 max-w-md text-[13px] text-muted">{msg}</p>
      {retry ? (
        <Button variant="secondary" size="sm" className="mt-4" onClick={retry}>
          Try again
        </Button>
      ) : null}
    </div>
  );
}

const TONE = { down: 'text-down', warn: 'text-warn', ok: 'text-ok' } as const;
/** A labelled figure. With `href` the whole figure is a drill-down link. */
export function Stat({ label, value, hint, tone, href }: { label: string; value: React.ReactNode; hint?: React.ReactNode; tone?: keyof typeof TONE; href?: string }) {
  const body = (
    <>
      <span className="block text-[13px] text-muted">{label}</span>
      <span className={cn('display mt-0.5 block text-[26px]', tone && TONE[tone])}>{value}</span>
      {hint ? <span className="mt-0.5 block text-xs text-muted">{hint}</span> : null}
    </>
  );
  return href ? (
    <Link href={href} className="-mx-2 block min-w-0 rounded-md px-2 py-1.5 transition-colors hover:bg-surface">
      {body}
    </Link>
  ) : (
    <div className="min-w-0 py-1.5">{body}</div>
  );
}

// ---------------------------------------------------------------- tables

export const Table = ({ children, className, stack, dense }: { children: React.ReactNode; className?: string; stack?: boolean; dense?: boolean }) => (
  <div className="overflow-x-auto" tabIndex={-1}>
    <table className={cn('w-full border-collapse text-left text-[13px] [&_tbody>tr:last-child>td]:border-b-0', stack && 'stack', dense && 'dense', className)}>{children}</table>
  </div>
);
export const Th = ({ children, className, onClick, sorted }: { children?: React.ReactNode; className?: string; onClick?: () => void; sorted?: 'asc' | 'desc' | false }) => {
  const Icon = sorted === 'asc' ? ArrowUp : sorted === 'desc' ? ArrowDown : ChevronsUpDown;
  return (
    <th scope="col" aria-sort={sorted === 'asc' ? 'ascending' : sorted === 'desc' ? 'descending' : undefined} className={cn('whitespace-nowrap border-b border-line px-4 py-2.5 text-xs font-medium text-subtle', className)}>
      {onClick ? (
        <button type="button" onClick={onClick} className={cn('-mx-1 inline-flex items-center gap-1 rounded-sm px-1 py-0.5 hover:text-fg', sorted && 'font-semibold text-fg')}>
          {children}
          <Icon className={cn('h-3 w-3', !sorted && 'opacity-60')} aria-hidden />
        </button>
      ) : (
        children
      )}
    </th>
  );
};
export const Tr = ({ children, className, ...p }: React.HTMLAttributes<HTMLTableRowElement>) => (
  <tr className={cn('transition-colors hover:bg-sunken [&:last-child>td]:border-b-0', className)} {...p}>
    {children}
  </tr>
);
/** `label` names the value when a stacked table collapses into records on small screens. */
export const Td = ({ children, className, colSpan, title, label }: { children?: React.ReactNode; className?: string; colSpan?: number; title?: string; label?: string }) => (
  <td colSpan={colSpan} title={title} data-label={label} className={cn('border-b border-line px-4 py-2.5 align-middle', className)}>
    {children}
  </td>
);

export function Pagination({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <div className="flex items-center justify-between border-t border-line px-4 py-2 text-[13px] text-muted">
      <span className="tabular">
        {total === 0 ? 0 : (page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} of {total}
      </span>
      <div className="flex items-center gap-1">
        <Button variant="ghost" size="icon" aria-label="Previous page" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <span className="tabular">
          {page} / {pages}
        </span>
        <Button variant="ghost" size="icon" aria-label="Next page" disabled={page >= pages} onClick={() => onPage(page + 1)}>
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- dialog

export function Dialog({ open, onOpenChange, title, description, children }: { open: boolean; onOpenChange: (o: boolean) => void; title: string; description?: string; children: React.ReactNode }) {
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-40 bg-[#04252B]/60" />
        <D.Content className="rise fixed inset-x-0 top-[max(16px,8vh)] z-50 mx-auto max-h-[calc(100dvh-32px)] w-[min(calc(100vw-32px),560px)] overflow-y-auto rounded-lg border border-line bg-raised p-5 text-fg shadow-2xl">
          <div className="mb-4 flex items-start justify-between gap-4">
            <div>
              <D.Title className="display text-lg">{title}</D.Title>
              {description ? <D.Description className="mt-1 text-[13px] text-muted">{description}</D.Description> : <D.Description className="sr-only">{title}</D.Description>}
            </div>
            <D.Close asChild>
              <Button variant="ghost" size="icon" aria-label="Close">
                <X className="h-4 w-4" />
              </Button>
            </D.Close>
          </div>
          {children}
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

type Confirm = (o: { title: string; description: string; action: string }) => Promise<boolean>;
const ConfirmCtx = createContext<Confirm>(async () => false);
export const useConfirm = () => useContext(ConfirmCtx);
/** Replaces window.confirm: destructive actions name the consequence and the verb. */
export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [req, setReq] = useState<(Parameters<Confirm>[0] & { done: (ok: boolean) => void }) | null>(null);
  const ask = useCallback<Confirm>((o) => new Promise((done) => setReq({ ...o, done })), []);
  const finish = (ok: boolean) => {
    req?.done(ok);
    setReq(null);
  };
  return (
    <ConfirmCtx.Provider value={ask}>
      {children}
      <Dialog open={!!req} onOpenChange={(o) => !o && finish(false)} title={req?.title ?? 'Confirm'} description={req?.description}>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => finish(false)}>
            Cancel
          </Button>
          <Button variant="danger" onClick={() => finish(true)}>
            {req?.action}
          </Button>
        </div>
      </Dialog>
    </ConfirmCtx.Provider>
  );
}

// ---------------------------------------------------------------- misc

export function ThemeToggle() {
  const [dark, setDark] = useState(false);
  useEffect(() => setDark(document.documentElement.classList.contains('dark')), []);
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'}
      onClick={() => {
        const next = !dark;
        setDark(next);
        document.documentElement.classList.toggle('dark', next);
        try {
          localStorage.setItem('di-theme', next ? 'dark' : 'light');
        } catch {
          /* ignore */
        }
      }}
    >
      {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </Button>
  );
}

export function timeAgo(iso: string | null | undefined): string {
  if (!iso) return '—';
  const s = Math.round((Date.now() - Date.parse(iso)) / 1000);
  if (s < 0) return 'just now';
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

export const fmtDate = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '—');

/** Elapsed time between two instants, e.g. `3h 12m`. */

export { duration, titleCase };
