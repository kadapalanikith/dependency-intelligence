import type { Metadata } from 'next';
import Link from 'next/link';
import { Activity, Boxes, GitBranch, Network, ShieldAlert, Siren } from 'lucide-react';
import { buttonClass } from '@/components/styles';

export const metadata: Metadata = {
  title: 'Dependency Intelligence — know what your software depends on',
  alternates: { canonical: '/' },
};

const pillars = [
  { icon: Boxes, title: 'One inventory', body: 'npm and PyPI packages from your manifests and lockfiles, plus the APIs, databases and cloud services you register. Every record keeps its provenance: repository, file and scan.' },
  { icon: ShieldAlert, title: 'Security intelligence', body: 'Advisories from OSV and the GitHub Advisory Database, matched to the exact versions you run. Severity comes from the source — never invented.' },
  { icon: Activity, title: 'Availability evidence', body: 'Safe, scheduled HTTP checks with p50/p95/p99 latency. A single failed check never becomes an outage; confirmation takes repeated evidence.' },
  { icon: Siren, title: 'Provider incidents', body: 'Official status feeds from GitHub, Cloudflare, OpenAI, Anthropic, Vercel and more — clearly labelled as provider-reported.' },
  { icon: Network, title: 'Impact analysis', body: 'When something breaks or a CVE lands, see which projects, repositories, versions and services are affected — in one view.' },
  { icon: GitBranch, title: 'GitHub native', body: 'Install the GitHub App with read-only access. Pushes to the default branch trigger re-scans. We fetch manifests only, never your source code.' },
];

export default function Home() {
  return (
    <>
      <section className="relative overflow-hidden border-b border-line">
        <div className="ledger-grid absolute inset-0" aria-hidden />
        <div className="relative mx-auto grid max-w-6xl gap-12 px-6 py-20 lg:grid-cols-[1.05fr_1fr] lg:py-28">
          <div>
            <p className="font-mono text-xs uppercase tracking-[0.18em] text-accent">Dependency intelligence platform</p>
            <h1 className="mt-4 text-4xl font-semibold leading-[1.08] tracking-tight sm:text-5xl">
              Know everything your software depends on.
            </h1>
            <p className="mt-5 max-w-lg text-[15px] leading-relaxed text-muted">
              Detect when a package, API or provider becomes risky — and understand exactly which projects are affected, before your users do.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/register" className={buttonClass({ size: 'lg' })}>
                Create a free workspace
              </Link>
              <Link href="/features" className={buttonClass({ size: 'lg', variant: 'secondary' })}>
                See how it works
              </Link>
            </div>
          </div>
          <ImpactTrace />
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-6 py-20">
        <h2 className="max-w-xl text-2xl font-semibold tracking-tight">Signals that usually live in six different tools, joined into one dependency graph.</h2>
        <div className="mt-10 grid gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-2 lg:grid-cols-3">
          {pillars.map((p) => (
            <div key={p.title} className="bg-surface p-6">
              <p.icon className="h-5 w-5 text-accent" aria-hidden />
              <h3 className="mt-4 font-semibold">{p.title}</h3>
              <p className="mt-2 text-[13px] leading-relaxed text-muted">{p.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="border-y border-line bg-surface">
        <div className="mx-auto grid max-w-6xl gap-10 px-6 py-16 md:grid-cols-3">
          {[
            ['Evidence over alarms', 'Outages are classified Healthy → Degraded → Suspected → Confirmed from repeated observations and provider corroboration.'],
            ['Explainable risk', 'Every risk score lists the advisories, deprecations and incidents that produced it. It is a prioritisation aid, not a guarantee.'],
            ['Safe by construction', 'Monitoring requests are SSRF-hardened: private networks and cloud metadata endpoints are unreachable, every redirect is re-validated.'],
          ].map(([t, b]) => (
            <div key={t}>
              <h3 className="font-semibold">{t}</h3>
              <p className="mt-2 text-[13px] leading-relaxed text-muted">{b}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-6 py-20 text-center">
        <h2 className="text-2xl font-semibold tracking-tight">Start with one repository.</h2>
        <p className="mx-auto mt-3 max-w-md text-[13px] text-muted">Connect GitHub or register dependencies manually. Your first inventory takes minutes.</p>
        <Link href="/register" className={`${buttonClass({ size: 'lg' })} mt-6`}>
          Get started
        </Link>
      </section>
    </>
  );
}

/** Static illustration of an impact trace. Labelled as an example — not live data. */
function ImpactTrace() {
  const rows = [
    { proj: 'checkout-web', repo: 'acme/checkout', ver: '4.17.20' },
    { proj: 'admin-portal', repo: 'acme/admin', ver: '4.17.19' },
    { proj: 'billing-worker', repo: 'acme/billing', ver: '4.17.20' },
  ];
  return (
    <figure className="self-center rounded-lg border border-line bg-surface shadow-[0_1px_0_var(--color-line),0_24px_48px_-24px_rgb(0_0_0/0.25)]">
      <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
        <span className="font-mono text-[11px] uppercase tracking-wider text-subtle">Impact trace</span>
        <span className="rounded-sm bg-sunken px-1.5 py-0.5 font-mono text-[10px] text-subtle">example</span>
      </div>
      <div className="space-y-4 p-4">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 rounded-sm bg-suspect-bg px-1.5 py-0.5 text-[10px] font-semibold uppercase text-suspect">High</span>
          <div>
            <p className="font-mono text-[12.5px]">GHSA-xxxx-xxxx-xxxx · lodash</p>
            <p className="text-xs text-muted">Prototype pollution · affected &lt;4.17.21 · fixed 4.17.21</p>
          </div>
        </div>
        <div className="rounded-md border border-line">
          {rows.map((r) => (
            <div key={r.proj} className="grid grid-cols-[1fr_1fr_auto] gap-2 border-b border-line px-3 py-2 text-[12.5px] last:border-0">
              <span className="font-medium">{r.proj}</span>
              <span className="truncate font-mono text-muted">{r.repo}</span>
              <span className="font-mono text-suspect">{r.ver}</span>
            </div>
          ))}
        </div>
        <p className="text-xs text-muted">3 projects · 3 repositories · upgrade to <span className="font-mono">4.17.21</span></p>
      </div>
      <figcaption className="sr-only">Example of an advisory traced to affected projects, repositories and installed versions.</figcaption>
    </figure>
  );
}
