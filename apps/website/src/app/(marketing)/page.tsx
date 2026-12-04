import type { Metadata } from 'next';
import Link from 'next/link';
import { StatusGlyph } from '@/components/glyphs';
import { buttonClass } from '@/components/styles';
import { ImpactScene } from './impact-scene';

export const metadata: Metadata = {
  title: 'Dependency Intelligence — know what your software depends on',
  alternates: { canonical: '/' },
};

const FACTORS = [
  ['Vulnerabilities', 37],
  ['Degraded services', 6],
  ['Deprecated packages', 3],
] as const;

export default function Home() {
  return (
    <>
      <section className="stage">
        <div className="mx-auto max-w-6xl px-6 pb-14 pt-12 lg:pt-16">
          <div className="grid items-end gap-x-12 gap-y-6 lg:grid-cols-[1.35fr_1fr]">
            <h1 className="display text-[clamp(2.25rem,5.2vw,3.5rem)]">Know everything your software depends on.</h1>
            <div>
              <p className="text-base leading-relaxed text-muted">Detect when a package, API or provider becomes risky, and understand exactly which projects are affected, before your users do.</p>
              <div className="mt-5 flex flex-wrap gap-3">
                <Link href="/register" className={buttonClass({ size: 'lg' })}>Create a free workspace</Link>
                <Link href="/features" className={buttonClass({ size: 'lg', variant: 'secondary' })}>See how it works</Link>
              </div>
            </div>
          </div>
          <div className="mt-12">
            <ImpactScene />
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-6 py-20">
        <h2 className="display max-w-2xl text-3xl">Signals that usually live in six different tools, joined into one dependency graph.</h2>

        <div className="mt-14 grid items-start gap-10 lg:grid-cols-2">
          <div>
            <h3 className="display text-xl">One inventory, with provenance</h3>
            <p className="mt-3 max-w-lg text-[15px] leading-relaxed text-muted">npm and PyPI packages from your manifests and lockfiles, plus the APIs, databases and cloud services you register. Every record keeps its repository, file and scan. Install the GitHub App with read-only access and pushes to the default branch trigger re-scans. We fetch manifests only, never your source code.</p>
          </div>
          <div className="overflow-hidden rounded-lg border border-line" aria-label="Example inventory record" role="group">
            {[
              ['Package', 'express'],
              ['Installed', '4.19.2'],
              ['Declared', '^4.18.0'],
              ['Repository', 'northwind/checkout'],
              ['Found in', 'apps/web/pnpm-lock.yaml'],
            ].map(([k, v]) => (
              <div key={k} className="grid grid-cols-[110px_minmax(0,1fr)] border-b border-line px-5 py-3 last:border-0">
                <span className="text-[13px] text-subtle">{k}</span>
                <span className="font-mono text-[13px] [overflow-wrap:anywhere]">{v}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="bg-sunken">
        <div className="mx-auto max-w-6xl px-6 py-20">
          <h2 className="display max-w-2xl text-3xl">One failed check is never an outage.</h2>
          <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-muted">Scheduled HTTP checks with p50, p95 and p99 latency. A service moves down this scale only on repeated evidence, or when its provider’s official status feed corroborates it.</p>
          <ol className="mt-10 grid gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-2 lg:grid-cols-4">
            {(
              [
                ['HEALTHY', 'Healthy', 'Checks return the status you expect, inside your latency threshold.', 'text-ok'],
                ['DEGRADED', 'Degraded', 'One failure, or responses slower than the threshold.', 'text-warn'],
                ['SUSPECTED_OUTAGE', 'Suspected outage', 'Two consecutive failures.', 'text-suspect'],
                ['CONFIRMED_OUTAGE', 'Confirmed outage', 'Three failures, or two plus a provider-reported incident.', 'text-down'],
              ] as const
            ).map(([k, t, b, c]) => (
              <li key={k} className="bg-bg p-6">
                <span className={c}><StatusGlyph status={k} className="h-5 w-5" /></span>
                <h3 className="mt-4 text-[15px] font-semibold">{t}</h3>
                <p className="mt-1.5 text-sm text-muted">{b}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="mx-auto grid max-w-6xl items-center gap-12 px-6 py-20 lg:grid-cols-[1fr_1.2fr]">
        <div>
          <h2 className="display text-3xl">Risk that shows its working.</h2>
          <p className="mt-4 text-[15px] leading-relaxed text-muted">Every score lists the advisories, deprecations and incidents that produced it. Severity comes from OSV and the GitHub Advisory Database, never invented. It is a prioritisation aid, not a guarantee.</p>
        </div>
        <div className="rounded-lg border border-line p-6" role="group" aria-label="Example risk score">
          <div className="flex items-baseline gap-3">
            <span className="display text-5xl">46</span>
            <span className="text-sm text-muted">of 100, elevated (example)</span>
          </div>
          <ul className="mt-5 space-y-4">
            {FACTORS.map(([l, p]) => (
              <li key={l}>
                <div className="flex justify-between text-sm">
                  <span>{l}</span>
                  <span className="font-semibold">+{p}</span>
                </div>
                <div className="mt-1.5 h-2 rounded-r-full bg-accent" style={{ width: `${(p / 37) * 100}%` }} />
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="stage">
        <div className="mx-auto flex max-w-6xl flex-wrap items-end justify-between gap-8 px-6 py-16">
          <div>
            <h2 className="display text-3xl">Start with one repository.</h2>
            <p className="mt-3 max-w-md text-[15px] text-muted">Connect GitHub or register dependencies manually. Your first inventory takes minutes.</p>
          </div>
          <Link href="/register" className={buttonClass({ size: 'lg' })}>Get started</Link>
        </div>
      </section>
    </>
  );
}
