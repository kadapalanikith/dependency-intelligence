export function Hero({ eyebrow, title, children }: { eyebrow: string; title: string; children?: React.ReactNode }) {
  return (
    <section className="relative overflow-hidden border-b border-line">
      <div className="ledger-grid absolute inset-0" aria-hidden />
      <div className="relative mx-auto max-w-6xl px-6 py-16">
        <p className="font-mono text-xs uppercase tracking-[0.18em] text-accent">{eyebrow}</p>
        <h1 className="mt-3 max-w-3xl text-3xl font-semibold tracking-tight sm:text-4xl">{title}</h1>
        {children ? <div className="mt-4 max-w-2xl text-[15px] leading-relaxed text-muted">{children}</div> : null}
      </div>
    </section>
  );
}

export function Section({ title, children, id }: { title: string; children: React.ReactNode; id?: string }) {
  return (
    <section id={id} className="mx-auto grid max-w-6xl gap-6 border-b border-line px-6 py-12 last:border-0 md:grid-cols-[240px_1fr]">
      <h2 className="text-base font-semibold">{title}</h2>
      <div className="space-y-3 text-[14px] leading-relaxed text-muted [&_strong]:text-fg">{children}</div>
    </section>
  );
}
