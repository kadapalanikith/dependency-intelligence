# Security Architecture

## Threat model summary

| Asset | Threat | Control |
| --- | --- | --- |
| Tenant data | Cross-tenant read/write (IDOR) | Org-scoped queries, compound id+org lookups, 404 on foreign ids, integration tests |
| User accounts | Credential stuffing, brute force | argon2id, per-IP + per-account rate limits on auth routes, generic error messages |
| Sessions | Token theft / replay | 15-min EdDSA access JWT; rotating hashed refresh tokens with family reuse detection; HttpOnly SameSite=Strict cookie on web; SecureStore on mobile |
| Internal network | SSRF via monitored endpoints | `safe-fetch` (below) + egress firewall on worker subnet |
| GitHub access | Token leakage, over-privilege | GitHub App with read-only `contents` + `metadata`; installation tokens are short-lived and never persisted or sent to clients; App private key from secret store; webhook HMAC-SHA256 verification with constant-time compare |
| Stored secrets | DB compromise | AES-256-GCM envelope encryption (`ENCRYPTION_KEY`, versioned key id for rotation) for any stored credential |
| API | Injection, mass assignment | Zod schemas with `strict()` objects, Prisma parameterized queries |
| Audit | Repudiation | Append-only `AuditLog` for membership, role, project, integration, service changes |

## Authentication & sessions

See ADR-006. Additional rules:

- Login returns the same error for unknown user and wrong password; timing equalized with a
  dummy hash verify.
- Refresh token rotation is transactional; reuse revokes the family and is audit-logged.
- Logout revokes the refresh family. Password change revokes all families.
- Email links (reset, confirmation) carry a random single-use token in the URL fragment, stored hashed and
  claimed atomically. Forgot-password always answers 202; links are capped per account. A reset revokes every
  session. Confirmation needs a click so mail scanners cannot consume it. Queue jobs holding a link are
  removed within 1 hour.

## Authorization (RBAC)

| Action | VIEWER | MEMBER | ADMIN | OWNER |
| --- | :-: | :-: | :-: | :-: |
| Read org data | ✓ | ✓ | ✓ | ✓ |
| Manage projects, services, dependencies, scans | | ✓ | ✓ | ✓ |
| Manage GitHub installation, invitations, members (≤ own role) | | | ✓ | ✓ |
| Change owners, delete organization, billing | | | | ✓ |

The last owner cannot be removed or demoted.

## SSRF protection (`packages/engine/src/net`)

1. Parse URL; only `http:`/`https:`; no credentials in URL; port must be 80/443 unless in
   `MONITOR_ALLOWED_PORTS`.
2. Reject hostnames `localhost`, `*.localhost`, `*.internal`, `*.local`, metadata names
   (`metadata.google.internal`, etc.), and literal IPs that are non-public.
3. Resolve all A/AAAA records; **every** address must be public. Blocked ranges include
   0.0.0.0/8, 10/8, 100.64/10, 127/8, 169.254/16, 172.16/12, 192.0.0/24, 192.0.2/24,
   192.88.99/24, 192.168/16, 198.18/15, 198.51.100/24, 203.0.113/24, 224/4, 240/4,
   255.255.255.255, ::/128, ::1, ::ffff:0:0/96 (mapped → re-checked as IPv4), 64:ff9b::/96,
   100::/64, 2001::/23 special, 2001:db8::/32, fc00::/7, fe80::/10, ff00::/8.
4. Connect to the **validated IP** using a custom undici `connect` (DNS is not re-resolved by
   the socket), preserving `Host` and TLS SNI → DNS rebinding cannot swap the address.
5. Redirects handled manually (max 3), each target re-validated through steps 1–4.
6. Only `GET`/`HEAD`; no user-supplied bodies; user headers restricted to an allow-list.
7. Timeouts (connect + total), 64 KiB response body cap, response body discarded.
8. Defence in depth: production worker egress SG/NACL denies private ranges and
   169.254.169.254; IMDSv2 with hop limit 1 on any EC2.

Validation happens at API write time (fast feedback) **and** at every fetch in the worker
(authoritative).

## Webhooks

`X-Hub-Signature-256` verified over the raw request body with `crypto.timingSafeEqual`;
delivery id stored to reject replays; unknown installations ignored.

## Secrets & configuration

- All configuration via environment, validated at boot with Zod (`packages/config`); process
  exits on invalid config.
- `.env*` ignored by git; `.env.example` documents every variable without values.
- Logs redact `authorization`, `cookie`, `set-cookie`, `password`, `token`, `secret`.

## HTTP hardening

Helmet headers, strict CORS allow-list (`CORS_ORIGINS`), body size limit, global and
route-specific rate limits (`@nestjs/throttler`, Redis-backed in production), problem+json
errors without stack traces.

## Supply chain

`pnpm audit` in CI, lockfile committed, Dependabot/Renovate for updates, `pnpm` build scripts
restricted to an allow-list.
