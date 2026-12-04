export function Hero({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <section className="stage">
      <div className="mx-auto max-w-6xl px-6 pb-14 pt-12 lg:pt-16">
        <h1 className="display max-w-3xl text-[clamp(2rem,4.4vw,3rem)]">{title}</h1>
        {children ? <div className="mt-5 max-w-2xl text-base leading-relaxed text-muted">{children}</div> : null}
      </div>
    </section>
  );
}

export function Section({ title, children, id }: { title: string; children: React.ReactNode; id?: string }) {
  return (
    <section id={id} className="mx-auto max-w-6xl px-6">
      <div className="grid gap-x-10 gap-y-3 border-b border-line py-12 md:grid-cols-[280px_minmax(0,1fr)]">
        <h2 className="display text-xl">{title}</h2>
        <div className="max-w-[68ch] space-y-4 text-[15px] leading-relaxed text-muted [&_strong]:font-semibold [&_strong]:text-fg">{children}</div>
      </div>
    </section>
  );
}
