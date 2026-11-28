import type { Metadata } from 'next';
import Link from 'next/link';
import { Hero, Section } from '../prose';

export const metadata: Metadata = { title: 'Security', description: 'How Dependency Intelligence protects your code, credentials and data.', alternates: { canonical: '/security' } };

export default function Security() {
  return (
    <>
      <Hero eyebrow="Security" title="Built for teams who read the fine print.">
        A product that monitors your supply chain has to be held to a higher standard than the supply chain itself. Here is what we do.
      </Hero>
      <Section title="Tenant isolation">
        <p>Every organization-owned record is scoped by organization and every request is authorised against your membership on the server. Requests for another organization’s resources return “not found”. Cross-tenant access attempts are part of our automated test suite.</p>
      </Section>
      <Section title="GitHub access">
        <p>We use a <strong>GitHub App</strong> with read-only <strong>Contents</strong> and <strong>Metadata</strong> permissions. Installation tokens expire after an hour, are held in memory only and are never sent to browsers or devices.</p>
        <p>We download only supported manifest and lockfile paths, parse them, and store the resulting dependency records — not your files or source code. Webhooks are verified with HMAC-SHA256 signatures and de-duplicated.</p>
        <p>When connecting an installation we verify, through GitHub OAuth, that you actually have access to it.</p>
      </Section>
      <Section title="Safe monitoring">
        <p>Health checks are restricted to GET and HEAD. Destinations must resolve exclusively to public addresses — loopback, private IPv4/IPv6 ranges, link-local and cloud metadata endpoints are refused. DNS is resolved and validated inside the connection itself, so a DNS-rebinding answer cannot redirect a request, and every HTTP redirect is re-validated.</p>
      </Section>
      <Section title="Accounts & sessions">
        <p>Passwords are hashed with <strong>argon2id</strong>. Access tokens are short-lived Ed25519-signed JWTs. Refresh tokens are rotated on every use and stored only as hashes; reuse of a rotated token revokes the whole session family. On the web, the refresh token is an HttpOnly, SameSite=Strict cookie that JavaScript cannot read.</p>
      </Section>
      <Section title="Operations">
        <p>Input validation on every endpoint, rate limiting, structured audit logs for membership, integration and configuration changes, encrypted secrets at rest (AES-256-GCM), and dependency auditing in CI.</p>
      </Section>
      <Section title="Report a vulnerability">
        <p>Please report suspected vulnerabilities privately through our <Link className="text-accent underline" href="/contact">contact form</Link> with the subject “Security”. Do not test against other customers’ data.</p>
      </Section>
    </>
  );
}
