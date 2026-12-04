import type { Metadata } from 'next';
import { Hero, Section } from '../prose';

export const metadata: Metadata = {
  title: 'Features',
  description: 'Dependency discovery, vulnerability intelligence, health monitoring, provider status, impact analysis and explainable risk.',
  alternates: { canonical: '/features' },
};

export default function Features() {
  return (
    <>
      <Hero title="From manifest to impact radius in one system.">
        Every capability works from evidence you can inspect: the file a dependency came from, the advisory that matched it, the observations that confirmed an outage.
      </Hero>
      <Section title="Dependency discovery">
        <p>Reads <strong>package.json, package-lock.json, npm-shrinkwrap.json, pnpm-lock.yaml, yarn.lock</strong> (classic and Berry), <strong>requirements*.txt, pyproject.toml</strong> (PEP 621, PEP 735 and Poetry) and <strong>poetry.lock</strong>.</p>
        <p>Extracts the installed version, declared constraint, direct or transitive classification where the files allow it, and the exact source file. Each record links to the scan that produced it.</p>
        <p>Register dependencies manually for code that is not on GitHub. Importing a package name in source code is never treated as proof that an integration is active.</p>
      </Section>
      <Section title="Vulnerability intelligence">
        <p>Installed versions are matched against <strong>OSV</strong> (which includes the GitHub Advisory Database, PyPA and npm advisories) and, when configured, the <strong>GitHub Security Advisory API</strong>.</p>
        <p>Advisories are deduplicated by their aliases (GHSA, CVE). Severity is taken from the advisory database or computed from its CVSS v3 vector; if neither exists the advisory is shown as <strong>Unrated</strong>. Malicious-package advisories are flagged and escalated.</p>
      </Section>
      <Section title="Health monitoring">
        <p>Scheduled <strong>GET/HEAD</strong> checks with configurable interval, timeout, expected status range and latency threshold. Observations record HTTP status, latency, DNS, TLS, timeout and connection failures.</p>
        <p>Metrics: uptime, failure rate, average, p50, p95 (20+ samples) and p99 (100+ samples). Classification is conservative: one failure is <strong>Degraded</strong>, two are a <strong>Suspected outage</strong>, three — or two corroborated by a provider incident — are a <strong>Confirmed outage</strong>.</p>
      </Section>
      <Section title="Provider status">
        <p>Official Statuspage feeds for GitHub, Cloudflare, npm, OpenAI, Anthropic, Twilio/SendGrid, DigitalOcean, Sentry, Supabase, Vercel and Atlassian are polled and normalised. Provider-reported incidents are always labelled as such and kept separate from our own observations.</p>
      </Section>
      <Section title="Impact & risk">
        <p>For any advisory, package or provider incident, see the affected projects, repositories, installed versions and services. Risk indicators are additive and capped per category, and every point is attributed to a piece of evidence.</p>
      </Section>
      <Section title="Notifications">
        <p>Email, mobile push and in-app notifications for outages, degradations, critical and malicious advisories, provider incidents and deprecations — with per-event, per-channel preferences and duplicate suppression.</p>
      </Section>
      <div className="pb-16" />
    </>
  );
}
