# Dependency Intelligence Platform

> Know everything your applications depend on, detect when something becomes risky,
> and understand exactly which projects are affected.

Dependency Intelligence is a multi-tenant SaaS platform for engineering teams. It builds an
inventory of everything your software depends on — open-source packages, third-party APIs,
cloud services, databases and infrastructure providers — and continuously watches those
dependencies for risk:

- **Security** — vulnerabilities and malicious-release advisories from OSV and GitHub Security Advisories.
- **Availability** — safe, scheduled HTTP health checks with latency percentiles and multi-observation outage confirmation.
- **Provider incidents** — normalized feeds from official provider status pages.
- **Change** — new releases, deprecations and breaking-change indicators.
- **Impact** — exactly which organizations, projects, repositories and installed versions are affected.

## Repository layout

```text
apps/
  api/        NestJS REST API (modular monolith, OpenAPI)
  worker/     BullMQ background workers (monitoring, scanning, ingestion, notifications)
  website/    Next.js marketing site + authenticated desktop dashboard
  mobile/     Expo / React Native app (Android, iOS, iPadOS)
packages/
  shared-types/   API types and contracts
  validation/     Zod schemas shared by clients and server
  api-client/     Typed HTTP client used by web and mobile
  config/         Environment validation and shared tooling config
  design-tokens/  Colors, spacing and typography for web and native
docs/             Architecture, product, security and development documentation
infra/            Docker and deployment assets
```

## Getting started

Prerequisites: Node.js 24 LTS, pnpm 11, Docker.

```bash
pnpm install
cp .env.example .env          # then fill in values
docker compose up -d          # PostgreSQL + Redis
pnpm db:migrate               # apply Prisma migrations
pnpm db:seed                  # optional development seed data
pnpm dev                      # api, worker and website
pnpm --filter @di/mobile start
```

See [`docs/development/progress.md`](docs/development/progress.md) for the current
implementation state and [`docs/architecture/system-architecture.md`](docs/architecture/system-architecture.md)
for the system design.

## License

Proprietary. All rights reserved.
