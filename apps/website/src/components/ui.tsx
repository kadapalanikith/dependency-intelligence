'use client';

export { buttonClass, cn } from './styles';

import type { VariantProps } from 'class-variance-authority';
import { AlertTriangle, ChevronLeft, ChevronRight, Inbox, Moon, Sun, X } from 'lucide-react';
import { Dialog as D } from 'radix-ui';
import { forwardRef, useEffect, useState } from 'react';
import { buttonClass, cn } from './styles';
import type { HealthStatus, Severity } from '@di/shared-types';


// ---------------------------------------------------------------- buttons & inputs

const button = buttonClass;
export type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof button>;
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(({ className, variant, size, ...p }, ref) => (
  <button ref={ref} className={cn(button({ variant, size }), className)} {...p} />
));
Button.displayName = 'Button';

const field = 'h-8 w-full rounded-md border border-line-strong bg-surface px-2.5 text-sm text-fg placeholder:text-subtle focus-visible:outline-2';
export const Input = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(({ className, ...p }, ref) => (
  <input ref={ref} className={cn(field, className)} {...p} />
));
Input.displayName = 'Input';

export const Select = forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(({ className, ...p }, ref) => (
  <select ref={ref} className={cn(field, 'pr-7', className)} {...p} />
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
    <span title={title} className={cn('inline-flex h-5 items-center gap-1 rounded-sm px-1.5 text-[11px] font-semibold uppercase tracking-wide', className)}>
      {children}
    </span>
  );
}

const STATUS: Record<HealthStatus, { label: string; cls: string; dot: string }> = {
  HEALTHY: { label: 'Healthy', cls: 'bg-ok-bg text-ok', dot: 'bg-ok' },
  DEGRADED: { label: 'Degraded', cls: 'bg-warn-bg text-warn', dot: 'bg-warn' },
  SUSPECTED_OUTAGE: { label: 'Suspected outage', cls: 'bg-suspect-bg text-suspect', dot: 'bg-suspect' },
  CONFIRMED_OUTAGE: { label: 'Outage', cls: 'bg-down-bg text-down', dot: 'bg-down' },
  UNKNOWN: { label: 'Unknown', cls: 'bg-unknown-bg text-unknown', dot: 'bg-unknown' },
  MAINTENANCE: { label: 'Maintenance', cls: 'bg-maint-bg text-maint', dot: 'bg-maint' },
};
export const statusLabel = (s: HealthStatus) => STATUS[s].label;
export function StatusBadge({ status, title }: { status: HealthStatus; title?: string }) {
  const s = STATUS[status];
  return (
    <Badge className={s.cls} title={title}>
      <span className={cn('h-1.5 w-1.5 rounded-full', s.dot)} aria-hidden />
      {s.label}
    </Badge>
  );
}
export const StatusDot = ({ status }: { status: HealthStatus }) => <span className={cn('inline-block h-2 w-2 rounded-full', STATUS[status].dot)} aria-label={STATUS[status].label} />;

const SEV: Record<Severity, string> = {
  CRITICAL: 'bg-down-bg text-down',
  HIGH: 'bg-suspect-bg text-suspect',
  MODERATE: 'bg-warn-bg text-warn',
  LOW: 'bg-accent-soft text-accent',
  UNRATED: 'bg-unknown-bg text-unknown',
};
export function SeverityBadge({ severity }: { severity: Severity }) {
  return <Badge className={SEV[severity]} title={severity === 'UNRATED' ? 'The advisory source did not provide a severity' : undefined}>{severity === 'MODERATE' ? 'Moderate' : severity.charAt(0) + severity.slice(1).toLowerCase()}</Badge>;
}

export const Mono = ({ children, className }: { children: React.ReactNode; className?: string }) => <span className={cn('font-mono text-[12.5px]', className)}>{children}</span>;

// ---------------------------------------------------------------- layout & states

export function PageHeader({ title, description, actions }: { title: string; description?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3 border-b border-line pb-4">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
        {description ? <p className="mt-1 max-w-2xl text-[13px] text-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function Panel({ title, actions, children, className, flush }: { title?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode; className?: string; flush?: boolean }) {
  return (
    <section className={cn('rounded-lg border border-line bg-surface', className)}>
      {title ? (
        <header className="flex items-center justify-between gap-2 border-b border-line px-4 py-2.5">
          <h2 className="text-[13px] font-semibold">{title}</h2>
          {actions}
        </header>
      ) : null}
      <div className={flush ? '' : 'p-4'}>{children}</div>
    </section>
  );
}

export const Skeleton = ({ className }: { className?: string }) => <div className={cn('skeleton h-4', className)} aria-hidden />;

export function TableSkeleton({ rows = 6, cols = 5 }: { rows?: number; cols?: number }) {
  return (
    <div className="divide-y divide-line" aria-busy="true" aria-label="Loading">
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

export function EmptyState({ title, description, action, icon: Icon = Inbox }: { title: string; description?: React.ReactNode; action?: React.ReactNode; icon?: React.ComponentType<{ className?: string }> }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      <Icon className="mb-3 h-6 w-6 text-subtle" />
      <p className="text-sm font-medium">{title}</p>
      {description ? <p className="mt-1 max-w-sm text-[13px] text-muted">{description}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function ErrorState({ error, retry }: { error: unknown; retry?: () => void }) {
  const msg = error instanceof Error ? error.message : 'Failed to load';
  return (
    <div className="flex flex-col items-center px-6 py-10 text-center" role="alert">
      <AlertTriangle className="mb-2 h-5 w-5 text-down" />
      <p className="text-sm font-medium">Couldn’t load this data</p>
      <p className="mt-1 text-[13px] text-muted">{msg}</p>
      {retry ? (
        <Button variant="secondary" size="sm" className="mt-3" onClick={retry}>
          Retry
        </Button>
      ) : null}
    </div>
  );
}

export function Stat({ label, value, hint, tone }: { label: string; value: React.ReactNode; hint?: React.ReactNode; tone?: 'down' | 'warn' | 'ok' }) {
  return (
    <div className="min-w-0 px-4 py-3">
      <div className="text-[11px] font-medium uppercase tracking-wider text-subtle">{label}</div>
      <div className={cn('tabular mt-1 text-2xl font-semibold tracking-tight', tone === 'down' && 'text-down', tone === 'warn' && 'text-warn', tone === 'ok' && 'text-ok')}>{value}</div>
      {hint ? <div className="mt-0.5 truncate text-xs text-muted">{hint}</div> : null}
    </div>
  );
}

// ---------------------------------------------------------------- tables

export const Table = ({ children, className }: { children: React.ReactNode; className?: string }) => (
  <div className="overflow-x-auto">
    <table className={cn('w-full border-collapse text-left text-[13px]', className)}>{children}</table>
  </div>
);
export const Th = ({ children, className, onClick, sorted }: { children?: React.ReactNode; className?: string; onClick?: () => void; sorted?: 'asc' | 'desc' | false }) => (
  <th scope="col" aria-sort={sorted === 'asc' ? 'ascending' : sorted === 'desc' ? 'descending' : undefined} className={cn('sticky top-0 border-b border-line bg-surface px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-subtle', onClick && 'cursor-pointer select-none hover:text-fg', className)} onClick={onClick}>
    {children}
    {sorted ? <span className="ml-1">{sorted === 'asc' ? '↑' : '↓'}</span> : null}
  </th>
);
export const Td = ({ children, className, colSpan, title }: { children?: React.ReactNode; className?: string; colSpan?: number; title?: string }) => (
  <td colSpan={colSpan} title={title} className={cn('border-b border-line px-3 py-2 align-middle', className)}>
    {children}
  </td>
);

export function Pagination({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <div className="flex items-center justify-between px-3 py-2 text-xs text-muted">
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
        <D.Overlay className="fixed inset-0 z-40 bg-black/40" />
        <D.Content className="fixed left-1/2 top-[12vh] z-50 w-[min(92vw,520px)] -translate-x-1/2 rounded-lg border border-line bg-raised p-5 shadow-xl">
          <div className="mb-4 flex items-start justify-between gap-4">
            <div>
              <D.Title className="text-base font-semibold">{title}</D.Title>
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
