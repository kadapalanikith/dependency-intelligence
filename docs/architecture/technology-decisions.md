# Technology Decisions (ADR log)

Each decision records context, the choice, alternatives considered and consequences.
Versions were verified against the npm registry on 2026-11-28, not assumed.

---

## ADR-001 — pnpm workspace monorepo, TypeScript 6.0

**Context.** Four applications share contracts, validation and design tokens.

**Decision.** pnpm 11 workspaces. TypeScript `~6.0.3` everywhere.

**Why not TypeScript 7.** TS 7 (the native Go compiler, `latest` on npm) is not yet what the
Expo SDK 58 template ships (`typescript ~6.0.3`), and NestJS relies on
`emitDecoratorMetadata` and the compiler API through its tooling. Using one compiler version
across the repo avoids subtle type differences between apps. Revisit when Expo moves to TS 7.

**Consequences.** Modern options only (`module: nodenext` / `bundler`, `strict`), since TS 6
deprecates legacy resolution modes.

---

## ADR-002 — Version alignment

| Concern | Choice | Reason |
| --- | --- | --- |
| Node.js | 24 LTS | Installed LTS; supports `require(esm)` unflagged, which lets CommonJS Nest code load ESM-only libraries |
| React | 19.3.0 (exact) in web and mobile | Expo SDK 58 `bundledNativeModules.json` pins `react 19.3.0`; one React copy avoids invalid-hook-call issues |
| Expo | SDK 58 (`expo 58.1.x`, `react-native 0.88.1`) | Current stable SDK; all native modules installed via the SDK's bundled version map |
| Next.js | 16.4.x | Current stable; peer range accepts React 19 |
| NestJS | 12.x | Current stable |
| Prisma | 7.10.1 (stable) | npm `latest` currently points to `8.0.0-rc.*`; release candidates are not used in production |
| BullMQ | 6.x with ioredis | Current stable |
| Zod | 4.x | Shared schemas for API validation and client forms |

---

## ADR-003 — Modular monolith API (NestJS)

**Decision.** One NestJS process with modules per business capability (auth, organizations,
projects, github, dependencies, services, monitoring, vulnerabilities, incidents, risk,
notifications, audit, billing). Modules talk through injected services, never through
each other's tables directly where a service exists.

**Alternatives.** Microservices — rejected: operational overhead without scaling need.

**Consequences.** Clear seams allow later extraction of e.g. monitoring if load requires.

---

## ADR-004 — Separate worker process (BullMQ)

**Decision.** `apps/worker` is an independent Node process consuming BullMQ queues and owning
repeatable schedules (BullMQ job schedulers). The API only enqueues jobs. Monitoring continues
without any client connected.

Queues: `health-check`, `repo-scan`, `vuln-sync`, `package-metadata`, `provider-status`,
`correlation`, `risk`, `notifications`.

**Consequences.** Every job is idempotent and retried with exponential backoff; stalled jobs are
recovered by BullMQ after worker restarts.

---

## ADR-005 — Additional shared packages: `db` and `engine`

**Context.** The brief lists five shared packages. The API and the worker both need the Prisma
client, and both need domain logic (lockfile parsing, SSRF-safe fetching, health
classification, risk scoring, version-range matching).

**Decision.** Add `packages/db` (Prisma schema, migrations, generated client, seed) and
`packages/engine` (pure, framework-free domain logic with unit tests). This avoids
duplicating business logic between `api` and `worker`, which the brief explicitly forbids.

---

## ADR-006 — Authentication: first-party token service in the API

**Requirements.** Works for native Expo clients and the web dashboard; tokens verifiable by the
backend; no secrets on clients; testable without third-party credentials.

**Options considered.**

| Option | Assessment |
| --- | --- |
| Clerk / Auth0 / WorkOS | Mature, MFA/SSO included. Requires external tenant + credentials to run or test anything; per-MAU cost; vendor lock-in. Good future option for enterprise SSO. |
| Supabase Auth | Ties identity to a second Postgres platform. |
| Better Auth (library) | Good TS library, but its request handler model duplicates NestJS routing/guards; more integration surface. |
| **First-party (chosen)** | Small, auditable surface using well-reviewed primitives; fully testable in CI. |

**Design.**

- Passwords hashed with **argon2id** (`argon2` package, OWASP parameters).
- **Access token**: JWT signed with **EdDSA (Ed25519)** via `jose`, 15-minute lifetime,
  `iss`/`aud` checked, `sub` = user id. No org claims in the token; membership is checked per
  request against the database so revocation is immediate.
- **Refresh token**: 256-bit random opaque value; only its SHA-256 hash is stored. Rotated on
  every use; tokens belong to a *family*; re-use of a rotated token revokes the whole family
  (theft detection). 30-day absolute lifetime.
- **Web**: the browser talks to the API through the Next.js same-origin rewrite (`/api/*`). The
  refresh token is an `HttpOnly; Secure; SameSite=Strict` cookie scoped to `/api/v1/auth`; the
  access token is kept in memory only. Refresh requires a custom header (CSRF defence in depth).
- **Mobile**: tokens returned in the response body and stored in `expo-secure-store`
  (Keychain / Android Keystore).
- Email verification and password reset use single-use hashed tokens.

**Consequences.** MFA and SSO (OIDC/SAML) are not in the first release; the token service is
isolated so an OIDC provider can be added behind the same session model.

---

## ADR-007 — Validation with Zod shared schemas

**Decision.** Request/response schemas live in `packages/validation` and are used by the API (a
global Zod validation pipe), the web forms and the mobile forms. OpenAPI documents are generated
from the same schemas.

---

## ADR-008 — Tenant isolation in the service layer

**Decision.** All organization-owned tables carry `organizationId`. Organization routes are
nested (`/orgs/:orgId/...`). An `OrgMemberGuard` resolves the caller's membership and role and
places an `OrgContext` on the request; every repository query filters by
`organizationId = ctx.orgId`. Lookups by id use compound `where { id, organizationId }`, so a
foreign id returns 404, not 403 (no existence oracle). Cross-tenant attempts are covered by
integration tests against a real PostgreSQL database.

Postgres Row Level Security is recorded as a future defence-in-depth layer.

---

## ADR-009 — SSRF-safe outbound HTTP

**Decision.** All user-supplied URLs are fetched through `engine/net/safe-fetch`, which resolves
DNS itself, rejects any non-public address (IPv4/IPv6 private, loopback, link-local, CGNAT,
multicast, metadata, IPv4-mapped IPv6, etc.), then connects to the *validated IP* with an
`undici` connector pinned to that address (prevents DNS rebinding between check and connect),
sends SNI/Host for the original hostname, follows at most 3 redirects re-validating each hop,
allows only GET/HEAD, ports 80/443 (plus explicitly allow-listed), and caps body size and time.
Production workers also run with network egress restricted at the infrastructure level.

---

## ADR-010 — Web: Next.js App Router with route groups

`(marketing)` group for public SEO pages (statically rendered) and `dashboard` area for the
authenticated client application. Tailwind CSS 4 + shadcn/ui-style components (copied into the
repo, owned by us) themed by `packages/design-tokens`.

---

## ADR-011 — Mobile: Expo Router, Continuous Native Generation

Native `android/` and `ios/` directories are generated by `expo prebuild` (CNG) and are not
committed. Builds are produced with EAS Build or local prebuild. Native look: platform tab
bars, large titles on iOS, native list rows rather than desktop tables.

---

## ADR-012 — Logging and errors

`pino` structured JSON logs (via `nestjs-pino` in the API) with request ids; secrets redacted
(`authorization`, cookies, tokens). Errors returned as RFC 9457 `application/problem+json`
without stack traces in production.
