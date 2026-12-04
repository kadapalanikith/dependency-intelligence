/** Mark: one load splitting along two orthogonal routes, the smallest possible load path. */
export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap">
      <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden className="shrink-0 text-accent" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round">
        <path d="M5 4v7a3 3 0 0 0 3 3h8a3 3 0 0 1 3 3v3" />
        <path d="M5 11v9" opacity=".55" />
        <rect x="2.5" y="1.5" width="5" height="5" fill="currentColor" stroke="none" />
        <rect x="2.5" y="17.5" width="5" height="5" fill="currentColor" stroke="none" opacity=".55" />
        <rect x="16.5" y="17.5" width="5" height="5" fill="currentColor" stroke="none" />
      </svg>
      {compact ? null : <span className="display text-[14px]">Dependency Intelligence</span>}
    </span>
  );
}
