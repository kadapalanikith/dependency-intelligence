import type { Metadata } from 'next';
import { Hero, Section } from '../prose';

export const metadata: Metadata = { title: 'About', description: 'Why we are building Dependency Intelligence.', alternates: { canonical: '/about' } };

export default function About() {
  return (
    <>
      <Hero eyebrow="About" title="Modern software is mostly other people’s software.">
        A typical service depends on hundreds of open-source packages and a handful of external APIs, each of which can break, degrade or become vulnerable without warning.
      </Hero>
      <Section title="The problem">
        <p>Vulnerability scanners know about packages but not about the payment API you call. Uptime tools know about endpoints but not which projects depend on them. Status pages tell you a provider is down, but not what that means for your teams.</p>
        <p>When something goes wrong, engineers spend the first hour answering a simple question: <strong>are we affected, and where?</strong></p>
      </Section>
      <Section title="Our approach">
        <p>We keep one graph of everything your projects depend on and attach every signal to it — advisories, our own observations, provider reports, deprecations. Every conclusion we show is traceable to the evidence behind it.</p>
      </Section>
      <Section title="Principles">
        <p><strong>Evidence before alarms.</strong> One failed check is not an outage. A CVE without a matching installed version is not a finding.</p>
        <p><strong>No invented numbers.</strong> Severities come from advisory sources. Risk scores show their working and are not presented as security guarantees.</p>
        <p><strong>Least access.</strong> Read-only GitHub permissions, manifests only, short-lived tokens.</p>
      </Section>
    </>
  );
}
