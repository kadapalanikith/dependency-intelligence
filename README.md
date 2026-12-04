<div align="center">

# Dependency Intelligence

**Know what your software depends on. Understand what happens when it fails.**

Dependency Intelligence maps the open-source packages and third-party services behind every project
in your organization, watches them for vulnerabilities, outages and provider incidents, and tells you
exactly which projects are affected and why.

[![CI](https://github.com/kadapalanikith/dependency-intelligence/actions/workflows/ci.yml/badge.svg)](https://github.com/kadapalanikith/dependency-intelligence/actions/workflows/ci.yml)
![Status: staging](https://img.shields.io/badge/status-staging%20ready-c98a0b)
![Node.js 24](https://img.shields.io/badge/node-%E2%89%A524-0a6470)
![pnpm 11](https://img.shields.io/badge/pnpm-11-0a6470)
![TypeScript](https://img.shields.io/badge/TypeScript-6-0a6470)
![License: proprietary](https://img.shields.io/badge/license-proprietary-566b72)

[Overview](#overview) · [Capabilities](#core-capabilities) · [Impact intelligence](#impact-intelligence) ·
[Architecture](#architecture) · [Getting started](#getting-started) · [Status](#project-status) ·
[Contributing](#contributing)

</div>

---

## Overview

A modern application rests on hundreds of packages and a handful of external services: a payment
API, an email provider, a model API, a CDN. When one of them breaks, the signals are scattered:

| The question | Where the answer usually lives |
| --- | --- |
| Is this new CVE in anything we ship? | A security feed, then a manual search through lockfiles |
| Is checkout failing because of us or Stripe? | Our monitoring, then the provider's status page |
| Which of our 40 repositories pin the deprecated package? | Nobody knows without scripting it |
| How risky is this project, and why? | A gut feeling |

Dependency Intelligence keeps one inventory of what each project depends on and joins it with live
security advisories, health checks and provider incidents. Every signal arrives already scoped to
**the projects it affects**, with the evidence behind it.

It is a multi-tenant platform with a web dashboard, a mobile app for Android, iOS and iPadOS, a REST
API and a background worker.

## Core capabilities

**Inventory**

- **Dependency discovery.** Scans connected GitHub repositories and parses `package.json`,
  `package-lock.json`, `npm-shrinkwrap.json`, `pnpm-lock.yaml`, `yarn.lock`, `pyproject.toml`,
  `poetry.lock` and `requirements*.txt`. It records installed versions, direct versus transitive
  dependencies, the source file and the scan that found them. Only manifest files are read; no source
  code is cloned or stored.
- **Manual dependencies.** Dependencies can also be added by hand, for projects that are not on GitHub.
- **Service registry.** Register the external APIs and endpoints a project calls, each with its own
  check interval.
- **Version tracking.** Package metadata from the npm registry and PyPI shows the latest release,
  major versions behind, deprecations and stale packages.

**Signals**

- **Vulnerability intelligence.** Advisories from [OSV](https://osv.dev), plus GitHub Security
  Advisories when a token is configured. They are merged by CVE/GHSA alias, and malicious-package
  advisories are treated separately.
- **Health monitoring.** Scheduled `GET`/`HEAD` checks with latency percentiles. A classifier moves
  services through `HEALTHY`, `DEGRADED`, `SUSPECTED_OUTAGE` and `CONFIRMED_OUTAGE` and only confirms an
  outage after several observations. Every check goes through an SSRF-safe fetcher.
- **Provider incidents.** Polls official status pages that use the Atlassian Statuspage API. Eleven
  providers are verified, including GitHub, Cloudflare, npm, OpenAI, Anthropic, Twilio, Vercel and
  Supabase. Provider-reported incidents are kept separate from incidents raised by our own monitoring.

**Decisions**

- **Impact analysis.** For any advisory or incident, lists the affected projects, repositories and
  installed versions in your organization.
- **Explainable risk scoring.** A transparent, additive 0–100 score per project, with a cap on each
  category. Every point is traced to a named factor with evidence (see below).
- **Incidents.** Outages open incidents with a timeline. They resolve automatically on recovery or can
  be resolved by hand.
- **Notifications.** In-app, email (SMTP) and Expo push notifications for outages, degradations,
  recoveries, critical vulnerabilities, malicious packages, provider incidents and deprecations.
  Each user sets their own preferences, and repeated events are deduplicated.

**Organization**

- **Organizations and projects.** Multi-tenant workspaces, invitations, and `OWNER` / `ADMIN` /
  `MEMBER` / `VIEWER` roles. An append-only audit log records membership, role, project,
  integration and service changes.
- **GitHub App integration.** Installation flow, repository selection, on-demand scans and re-scans
  on pushes to the default branch through signed webhooks. *Implemented, but not yet verified against
  a real GitHub App: no credentials were available. The scan logic is tested with an injected source.*

## Impact intelligence

Most tools stop at "package X has a vulnerability" or "provider Y is down". That is a fact about the
world, not about you. The useful question is **what it breaks for you**, and that needs the join that
Dependency Intelligence maintains:

```mermaid
flowchart LR
    A["Advisory<br/>(OSV, GHSA)"] --> P["Package @ installed version"]
    I["Outage or<br/>provider incident"] --> S["External service"]
    P --> PR["Affected projects<br/>and repositories"]
    S --> PR
    PR --> R["Risk score<br/>with evidence"]
    R --> N["Notification and<br/>incident timeline"]
    N --> E["Engineer investigates<br/>the right project first"]
```

- **Version-aware matching.** An advisory only counts if the *installed* version falls in the affected
  range (semver for npm, PEP 440 for PyPI), not merely because the package name appears.
- **Scoped to your organization.** Advisories and provider incidents are global, public data. Which
  tenant uses a package is tenant-owned and isolated.
- **Explainable, not magic.** The project risk score adds capped points from these factors:

  | Factor | Points |
  | --- | --- |
  | Known vulnerabilities, by severity (critical 25, high 12, moderate 5, low 1) | up to 50 |
  | Malicious-package advisories (40 each) | up to 60 |
  | Service outage (25), suspected outage (12), degradation (6) | up to 40 |
  | Active provider incidents (8 each) | up to 20 |
  | Deprecated packages (3 each) | up to 15 |
  | Major versions behind, stale packages (no release in 2 years) | up to 10 each |

  The total is capped at 100 and banded as `LOW`, `GUARDED` (≥10), `ELEVATED` (≥25), `HIGH` (≥50)
  or `SEVERE` (≥75). It is a prioritization aid, not a measure of security. Weights live in
  [`packages/engine/src/risk/score.ts`](packages/engine/src/risk/score.ts).

## Screenshots

There are no product screenshots in the repository yet. A screenshot plan is listed under
[Documentation gaps](#documentation-gaps). The interface uses the **Load Path** design language,
described in [`docs/design/design-system.md`](docs/design/design-system.md).

## How it works

1. **Create an organization and projects**, then invite your team.
2. **Connect sources.** Install the GitHub App and assign repositories to projects, or add
   dependencies by hand. Register the external services each project calls.
3. **Discover.** The worker scans supported manifests and lockfiles and records every dependency with
   its provenance. Pushes to the default branch trigger a re-scan.
4. **Watch.** Scheduled jobs sync advisories (default every 60 minutes), poll provider status pages
   (every 5 minutes), refresh package metadata (every 12 hours) and run each service's health check
   at its own interval.
5. **Correlate.** New advisories and incidents are joined to the projects that depend on them.
6. **Score.** Project risk snapshots are recomputed, with their contributing factors.
7. **Notify.** In-app, email and push notifications reach members according to their preferences.

## Architecture

```mermaid
flowchart TB
    subgraph Clients
        W["apps/website<br/>Next.js: marketing + dashboard"]
        M["apps/mobile<br/>Expo: Android, iOS, web"]
    end

    API["apps/api<br/>NestJS REST API /api/v1"]
    WK["apps/worker<br/>BullMQ processors and schedulers"]
    PG[("PostgreSQL<br/>via Prisma")]
    RD[("Redis<br/>queues and rate limits")]

    subgraph External["External sources"]
        GH["GitHub App API<br/>and webhooks"]
        INTEL["OSV, GitHub Advisories,<br/>npm registry, PyPI"]
        STATUS["Provider status pages"]
        EP["Monitored endpoints"]
        OUT["SMTP and Expo Push"]
    end

    W -- "same-origin /api/v1 rewrite,<br/>HttpOnly refresh cookie" --> API
    M -- "HTTPS + bearer token" --> API
    API --> PG
    API -- "enqueue jobs" --> RD
    GH -- "signed webhooks" --> API
    RD -- "consume" --> WK
    WK --> PG
    WK --> GH
    WK --> INTEL
    WK --> STATUS
    WK -- "SSRF-safe fetch" --> EP
    WK --> OUT
```

| Component | Responsibility |
| --- | --- |
| [`apps/website`](apps/website) | Static marketing pages and the authenticated dashboard: overview, projects, dependencies, vulnerabilities, monitoring, incidents, analytics, organizations, settings |
| [`apps/mobile`](apps/mobile) | Overview, incidents, vulnerabilities, services, inventory, projects, notifications, organization and settings; push notifications; tablet layouts |
| [`apps/api`](apps/api) | Auth, RBAC, tenancy, CRUD, GitHub App integration and webhooks, dashboard read models, job enqueueing, OpenAPI docs |
| [`apps/worker`](apps/worker) | Queues: `health-check`, `repo-scan`, `vuln-sync`, `package-metadata`, `provider-status`, `correlation`, `risk`, `notifications` |
| [`packages/engine`](packages/engine) | Pure domain logic: manifest parsers, version matching, SSRF-safe fetch, health classification, latency stats, risk scoring |

The API is a modular monolith. Background work runs in the worker, so the API stays responsive and
the worker can scale horizontally (BullMQ locks jobs, and schedulers are idempotent). For the full
design and data model see [`docs/architecture/system-architecture.md`](docs/architecture/system-architecture.md)
and [`docs/architecture/technology-decisions.md`](docs/architecture/technology-decisions.md).

## Technology stack

| Area | Technology |
| --- | --- |
| Web | Next.js 16, React 19, Tailwind CSS 4, Radix UI, TanStack Query, Recharts |
| Mobile | Expo SDK 58, React Native 0.88, Expo Router, Expo Notifications, SecureStore, react-native-svg |
| Backend | NestJS 12, Zod 4, argon2id, `jose` (EdDSA JWT), Helmet, `@nestjs/throttler`, pino, OpenAPI (Swagger) |
| Background processing | BullMQ 6 on Redis, undici, nodemailer, `expo-server-sdk`, semver, PEP 440 |
| Database | PostgreSQL 17, Prisma 7 |
| Infrastructure | Docker images for API, worker and website; Docker Compose for local data stores; GitHub Actions CI |
| Testing | Vitest, Supertest, Playwright, axe-core (WCAG 2.1 AA checks) |
| Tooling | pnpm workspaces, TypeScript 6, ESLint, Prettier |

## Repository structure

```text
dependency-intelligence/
├── apps/
│   ├── api/             NestJS REST API (modules: auth, organizations, projects, dependencies,
│   │                    services, github, vulnerabilities, intelligence, notifications, contact, health)
│   ├── worker/          BullMQ processors: health, scan, vulns, intel, correlation, risk, notifications
│   ├── website/         Next.js marketing site and dashboard; Playwright e2e in e2e/
│   └── mobile/          Expo app (expo-router screens in app/, shared UI in src/)
├── packages/
│   ├── engine/          Parsers, advisory matching, SSRF-safe networking, health, risk
│   ├── db/              Prisma schema, migrations, client and seed
│   ├── shared-types/    API types, domain enums, queue names, presentation helpers
│   ├── validation/      Zod schemas shared by clients and server
│   ├── api-client/      Typed HTTP client used by web and mobile
│   ├── config/          Environment validation and shared configuration
│   └── design-tokens/   Load Path colors, spacing and typography for CSS and React Native
├── infra/
│   ├── docker/          Dockerfile.service (api, worker) and Dockerfile.website
│   └── postgres/        init.sql (creates the integration-test database)
├── docs/                Product, architecture, design, security, operations and release docs
├── scripts/             generate-dev-secrets.mjs
└── docker-compose.yml   PostgreSQL, Redis and Mailpit for local development
```

## Getting started

### Prerequisites

- **Node.js 24** or newer (`engines` in [`package.json`](package.json))
- **pnpm 11** (pinned to `pnpm@11.22.0` through `packageManager`; `corepack enable` provides it)
- **Docker** with Compose, for PostgreSQL, Redis and Mailpit

### 1. Install

```bash
git clone https://github.com/kadapalanikith/dependency-intelligence.git
cd dependency-intelligence
corepack enable
pnpm install
```

### 2. Configure

```bash
cp .env.example .env
node scripts/generate-dev-secrets.mjs
```

The script prints `ENCRYPTION_KEY`, `JWT_PRIVATE_KEY` and `JWT_PUBLIC_KEY`. Paste them into `.env`.
The defaults in [`.env.example`](.env.example) match the Compose services. Never commit `.env`.

### 3. Start the data stores

```bash
docker compose up -d
```

This starts PostgreSQL 17 on `5432`, Redis 7 on `6379` and Mailpit (SMTP `1025`, inbox UI at
<http://localhost:8025>). On first start, PostgreSQL also creates the `dependency_intelligence_test`
database.

### 4. Database

```bash
pnpm build:packages   # build shared packages and generate the Prisma client
pnpm db:migrate       # prisma migrate deploy
pnpm db:seed          # optional: provider catalogue plus a demo organization
```

The seed signs you in as `demo@example.com`. The development password is set in
[`packages/db/src/seed.ts`](packages/db/src/seed.ts).

### 5. Run

```bash
pnpm dev
```

This builds the shared packages, then runs the API, worker and website in watch mode.

| What | Where |
| --- | --- |
| Website and dashboard | <http://localhost:3000> |
| API | <http://localhost:4000/api/v1> |
| API docs (Swagger, when `SWAGGER_ENABLED=true`) | <http://localhost:4000/api/docs> |
| API health | <http://localhost:4000/api/v1/health> |
| Worker health | <http://localhost:4100/health> |
| Mailpit inbox (password reset and verification emails) | <http://localhost:8025> |

### 6. Mobile

```bash
pnpm --filter @di/mobile start   # Expo dev server (scan the QR code with Expo Go or a dev build)
pnpm --filter @di/mobile web     # run the app in a browser
```

The app calls `EXPO_PUBLIC_API_URL`, which defaults to `http://localhost:4000/api/v1`. A physical
device or Android emulator cannot reach `localhost` on your machine, so set it to an address the
device can reach. Native builds (`expo run:android`, `expo run:ios`) need the Android SDK or Xcode.

## Configuration

All variables are listed with comments in [`.env.example`](.env.example) and are validated at
startup by [`packages/config`](packages/config). A process with invalid configuration exits instead
of running.

| Category | Variables | Notes |
| --- | --- | --- |
| Data stores | `DATABASE_URL`, `TEST_DATABASE_URL`, `REDIS_URL` | The test URL must name a `_test` database |
| Security | `ENCRYPTION_KEY`, `JWT_PRIVATE_KEY`, `JWT_PUBLIC_KEY`, `JWT_ISSUER`, `JWT_AUDIENCE`, token TTLs | Generate with `scripts/generate-dev-secrets.mjs` |
| API | `PORT`, `APP_URL`, `CORS_ORIGINS`, `TRUST_PROXY`, `SWAGGER_ENABLED` | Set `TRUST_PROXY=true` behind a load balancer |
| Worker | `WORKER_CONCURRENCY`, `WORKER_HEALTH_PORT`, `SCHEDULERS_ENABLED`, sync intervals | |
| GitHub App (optional) | `GITHUB_APP_ID`, `GITHUB_APP_SLUG`, `GITHUB_APP_PRIVATE_KEY`, `GITHUB_WEBHOOK_SECRET`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | GitHub features report "not configured" without them. Required permissions are in `.env.example` |
| Advisories (optional) | `GITHUB_ADVISORY_TOKEN` | Enables GitHub Security Advisories; no scopes needed |
| Notifications (optional) | `SMTP_URL`, `EMAIL_FROM`, `EXPO_ACCESS_TOKEN` | Mailpit is used locally |
| SSRF policy | `MONITOR_ALLOWED_PORTS`, `MONITOR_ALLOW_PRIVATE_NETWORKS` | The private-network switch is for tests and is refused in production |
| Web and mobile | `API_INTERNAL_URL`, `EXPO_PUBLIC_API_URL` | |

## Testing and quality

```bash
pnpm lint          # ESLint across the monorepo
pnpm typecheck     # tsc in every package
pnpm test          # all package test suites, one package at a time
```

| Suite | Command | Needs |
| --- | --- | --- |
| Engine (parsers, versions, SSRF, health, risk) | `pnpm --filter @di/engine test` | Nothing |
| Config and API client | `pnpm --filter @di/config --filter @di/api-client test` | Nothing |
| API integration (auth, tenancy, RBAC, inventory) | `pnpm --filter @di/api test:integration` | PostgreSQL test database, Redis |
| Worker | `pnpm --filter @di/worker test` | PostgreSQL test database, Redis |
| Website design and accessibility (API fixtures) | `pnpm --filter @di/website exec playwright test design --project desktop` | Built website on port 3000 |
| Website end-to-end | `pnpm --filter @di/website e2e` | Full running stack |
| Mobile build check | `pnpm --filter @di/mobile exec expo export --platform android --platform ios --platform web` | Nothing |

The integration tests refuse to run unless `TEST_DATABASE_URL` names a database ending in `_test`.
Apply migrations to it once by running `pnpm db:migrate` with `DATABASE_URL` set to that URL. The API
and worker suites share the test database, which is why `pnpm test` runs packages one at a time.

[CI](.github/workflows/ci.yml) runs lint, migrations, typecheck, unit and integration tests, the
website build, the design and accessibility suite, the mobile export for all three platforms, and
`pnpm audit`.

## Security

Implemented controls, described in full in
[`docs/security/security-architecture.md`](docs/security/security-architecture.md):

- **Authentication.** argon2id password hashing. Short-lived EdDSA access tokens. Rotating, hashed
  refresh tokens with reuse detection that revokes the whole token family. On the web the refresh
  token lives in an HttpOnly `SameSite=Strict` cookie; on mobile it is kept in SecureStore. Login
  errors and timing are the same for unknown users and wrong passwords.
- **Password reset and email links.** Single-use, hashed, expiring tokens carried in the URL fragment.
  A reset revokes every session.
- **Tenant isolation.** Queries are scoped to the organization, lookups combine id and organization, and
  foreign ids return `404`. All of this is covered by integration tests.
- **Authorization.** Role-based access control with four roles. The last owner cannot be removed or
  demoted.
- **SSRF protection.** Monitored URLs are restricted to http/https on allowed ports. Every resolved
  address must be public, and the connection is pinned to the validated IP, which defeats DNS
  rebinding. Redirects are re-validated, with bounded timeouts and response size. URLs are checked
  when saved and again on every fetch.
- **GitHub.** Read-only App permissions. Short-lived installation tokens are never persisted or sent
  to clients. Webhooks are HMAC-SHA256 verified with a constant-time comparison and replay protection.
- **Credentials at rest.** Stored credentials use AES-256-GCM encryption with a versioned key id.
- **Input and HTTP.** Strict Zod schemas, parameterized queries through Prisma, Helmet headers, a CORS
  allow-list, body size limits, global and stricter auth-route rate limits (Redis-backed), and problem+json errors
  without stack traces. Logs redact tokens, cookies and passwords.
- **Supply chain.** Committed lockfile, an allow-list for install scripts, and `pnpm audit` in CI.

No external penetration test has been performed, and the project makes no compliance claims. To
report a vulnerability, contact the repository owner privately through GitHub rather than opening a
public issue.

## Project status

**Ready for a staging deployment, not for production or app-store release.** The source of truth is
[`docs/release/release-readiness.md`](docs/release/release-readiness.md).

| State | Areas |
| --- | --- |
| Implemented and verified | Website and dashboard; API, worker, monitoring, advisories, risk; password reset; mobile app on its web target; Docker images built and run locally |
| Implemented, awaiting external verification | Native Android and iOS apps (bundles export; never run on a device), Expo push (needs an EAS project), GitHub App (needs real credentials), GitHub Actions (not yet green on GitHub), production deployment (nothing hosted yet) |
| Implemented with an open decision | Email verification works but does not restrict unconfirmed accounts. Whether to enforce it is a production release decision |
| Not implemented | Browser Web Push (dashboard notifications only while it is open); status feeds for AWS, Stripe and Datadog, which have no Statuspage API (their endpoints can still be health-checked) |
| Blocked by external requirements | Native builds (need the Android SDK, a Mac or EAS); a real GitHub App, SMTP provider and hosting environment |

Supported ecosystems today are **npm** and **PyPI**.

**Next steps:** a green CI run; native builds and a device pass on each platform; verification against a
real GitHub App, SMTP provider and hosting environment. Optional later work includes Web Push and
status feeds for providers without a Statuspage API.

## Contributing

1. **Branch** from `main` with a descriptive name (`feat/…`, `fix/…`, `docs/…`). External contributors
   should fork first.
2. **Set up** as in [Getting started](#getting-started).
3. **Keep quality green.** `pnpm lint`, `pnpm typecheck` and the relevant test suites must pass. Run the
   integration tests for any API, worker or database change.
4. **Test behavior, not just types.** New domain logic belongs in `packages/engine` with unit tests.
   New endpoints need integration tests that cover tenant isolation and roles.
5. **Validate at the boundary.** Request bodies use shared Zod schemas from `packages/validation`, and
   clients use `packages/api-client`.
6. **Open a pull request** with a summary, the verification you ran, and anything left unverified.
   CI must pass before review.
7. **Database changes** need a Prisma migration (`pnpm db:migrate:dev`). Never run `migrate dev`
   against a shared environment.
8. **Security issues** go to the repository owner privately, not into a public issue.

## License

Proprietary. All rights reserved. The repository has no open-source license file, so no license to
use, copy, modify or distribute this code is granted, even though the source can be viewed on GitHub.

## Links

- Repository: <https://github.com/kadapalanikith/dependency-intelligence>
- Product requirements: [`docs/product/PRD.md`](docs/product/PRD.md)
- Architecture: [`docs/architecture/system-architecture.md`](docs/architecture/system-architecture.md)
- Design system: [`docs/design/design-system.md`](docs/design/design-system.md)
- Security: [`docs/security/security-architecture.md`](docs/security/security-architecture.md)
- Deployment and operations: [`docs/operations/deployment.md`](docs/operations/deployment.md)
- Release readiness: [`docs/release/release-readiness.md`](docs/release/release-readiness.md)
- Development progress: [`docs/development/progress.md`](docs/development/progress.md)

## Documentation gaps

Known gaps in this README and the wider docs. They are listed here so they are not mistaken for
finished work.

- **Screenshots wanted** (store under `docs/assets/`): dashboard overview with the load map;
  vulnerability detail with affected projects; incident timeline; monitoring with latency; project risk
  breakdown; the mobile overview on a phone and a tablet.
- `docs/security/security-architecture.md` mentions Dependabot or Renovate, but neither is configured
  in `.github/`.
- The AWS topology in the architecture and operations docs is a reference design and has not been
  deployed.
