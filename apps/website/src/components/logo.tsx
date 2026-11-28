/** Wordmark: a node with three outgoing edges — a dependency graph reduced to its smallest form. */
export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap font-semibold tracking-tight">
      <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden className="text-accent">
        <rect x="2.5" y="9.5" width="5" height="5" rx="1.2" fill="currentColor" />
        <path d="M7.5 12 H11 M11 12 L16 5.5 M11 12 H16.5 M11 12 L16 18.5" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinecap="round" />
        <circle cx="18" cy="5" r="2.2" fill="none" stroke="currentColor" strokeWidth="1.6" />
        <circle cx="18.6" cy="12" r="2.2" fill="none" stroke="currentColor" strokeWidth="1.6" />
        <circle cx="18" cy="19" r="2.2" fill="currentColor" />
      </svg>
      {compact ? null : <span className="text-[14px]">Dependency<span className="text-muted"> Intelligence</span></span>}
    </span>
  );
}
