# System Architecture

## Overview

```text
                 ┌──────────────┐        ┌──────────────┐
  Browser ──────▶│ apps/website │        │ apps/mobile  │◀── iOS / Android
                 │  Next.js     │        │  Expo        │
                 └──────┬───────┘        └──────┬───────┘
                        │ same-origin /api/*    │ HTTPS + Bearer
                        ▼                       ▼
                 ┌─────────────────────────────────────┐
                 │ apps/api  (NestJS modular monolith) │──── GitHub (App API, webhooks)
                 └──────┬─────────────────┬────────────┘
                        │ Prisma           │ enqueue (BullMQ)
                        ▼                  ▼
                 ┌────────────┐     ┌────────────┐
                 │ PostgreSQL │◀────│  Redis     │
                 └────────────┘     └─────┬──────┘
                        ▲                 │ consume
                        │          ┌──────▼──────────────────────┐
                        └──────────│ apps/worker (BullMQ)        │── OSV, GHSA, npm, PyPI,
                                   │ schedulers + processors     │   provider status pages,
                                   └─────────────────────────────┘   monitored endpoints (SSRF-safe)
```

## Components

| Component | Responsibility |
| --- | --- |
| `apps/website` | Marketing pages (static, SEO) and authenticated desktop dashboard (client-side data fetching through a same-origin rewrite to the API) |
| `apps/mobile` | Native app: overview, incidents, vulnerabilities, services, settings, push notifications |
| `apps/api` | Auth, RBAC, tenancy, CRUD, GitHub App integration and webhooks, read models for dashboards, job enqueueing |
| `apps/worker` | Health checks, repository scans, vulnerability/package/provider ingestion, correlation, risk, notifications |
| `packages/db` | Prisma schema, migrations, client, seed |
| `packages/engine` | Pure domain logic: manifest/lockfile parsers, version matching, SSRF-safe fetch, health classification, latency stats, risk scoring |
| `packages/validation` | Zod schemas (API contracts) |
| `packages/shared-types` | Types inferred from schemas and domain enums |
| `packages/api-client` | Typed fetch client used by web and mobile |
| `packages/config` | Env validation, shared tsconfig/eslint |
| `packages/design-tokens` | Color, spacing, typography tokens (web CSS variables + native objects) |

## Data model (core)

```text
User ─< Membership >─ Organization ─< Project ─< ProjectRepository >─ Repository ─< Scan
                          │                │                                   │
                          │                ├─< ProjectDependency >── Package ─< PackageVersion
                          │                │        (installed version, direct/transitive, source file, scanId)
                          │                └─< Service ─< HealthCheck (observations)
                          │                              └─< ServiceStatusChange
                          ├─< GitHubInstallation
                          ├─< Invitation
                          ├─< Incident ─< IncidentEvent      (our monitoring)
                          ├─< RiskSnapshot                   (explainable factors JSON)
                          ├─< Notification / NotificationPreference
                          └─< AuditLog

Global (not tenant-owned): Package, PackageVersion, Advisory, AdvisoryAffected,
Provider, ProviderIncident (provider-reported, kept separate from our incidents)
```

Global intelligence (advisories, package metadata, provider incidents) is shared across tenants
because it is public data; *which* tenant uses a package is tenant-owned and isolated.

## Key flows

**Repository scan.** User connects GitHub App → selects repositories → API enqueues
`repo-scan` → worker obtains a short-lived installation token, fetches only supported
manifest/lockfile paths via the Git Trees + Contents APIs (no clone, no source stored),
parses with `engine/parsers`, upserts `Package`/`ProjectDependency` rows tagged with the scan
id (provenance), marks dependencies absent from the new scan as removed, then enqueues
`vuln-sync` for the touched packages. Push webhooks to the default branch trigger re-scans.

**Health monitoring.** A BullMQ job scheduler per enabled service fires at its interval.
Worker performs a safe GET/HEAD via `safe-fetch`, stores a `HealthCheck` observation, then
runs the classifier over the recent window plus active provider incidents. Status transitions
(e.g. `HEALTHY → SUSPECTED_OUTAGE → CONFIRMED_OUTAGE`) are recorded and open/resolve
`Incident`s, which enqueue correlation and notifications.

**Vulnerability intelligence.** OSV `querybatch` for all known (ecosystem, name, version)
tuples; full advisory fetched by id; normalized into `Advisory` + `AdvisoryAffected` with
source, aliases (CVE/GHSA) for deduplication, and ingestion timestamps. GitHub advisories
are fetched when a token is configured and merged by alias.

**Impact analysis.** For an advisory or provider incident, a single query joins
`ProjectDependency`/`Service` → `Project` → `Organization` to list affected projects,
repositories and installed versions, scoped to the caller's organization.

## Deployment (AWS)

- ECS Fargate services: `api`, `worker`, `website` (container images built by GitHub Actions,
  pushed to ECR).
- RDS PostgreSQL (Multi-AZ, automated backups + PITR), ElastiCache Redis.
- ALB with TLS (ACM). Worker tasks in private subnets with egress through NAT + egress
  security group / network firewall that blocks RFC1918 and metadata ranges.
- Secrets in AWS Secrets Manager injected as task env vars.

See `docs/operations/` for deployment and backup procedures.
