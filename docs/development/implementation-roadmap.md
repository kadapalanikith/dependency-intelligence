# Implementation Roadmap

Milestones execute in order. Each milestone ends with lint, typecheck, tests and an update
to `progress.md`.

| # | Milestone | Exit criteria |
| - | --- | --- |
| 0 | Assessment & planning | Docs in `docs/` committed |
| 1 | Monorepo foundation | All workspaces install, typecheck, build; apps start |
| 2 | Infrastructure | Compose Postgres+Redis healthy; Prisma migrate + seed; `/health` checks DB and Redis |
| 3 | Identity & organizations | Register/login/refresh/logout; orgs, memberships, RBAC, invitations; cross-tenant tests pass |
| 4 | Frontend foundations | Marketing site, dashboard shell + auth, mobile shell + auth, wired to API |
| 5 | Projects & GitHub | Project CRUD; GitHub App install flow; repo selection; webhooks; scan jobs; history |
| 6 | Dependency discovery | npm + PyPI parsers with fixtures; inventory; manual deps & services |
| 7 | Health monitoring | Scheduler, SSRF-safe checks, history, percentiles, classifier, provider status |
| 8 | Security intelligence | OSV + GHSA ingestion, matching, dedup, package metadata/deprecation |
| 9 | Risk & impact | Impact queries, incident correlation, explainable risk + history |
| 10 | Notifications | Email (SMTP), Expo push, browser, preferences, dedup |
| 11 | Production hardening | CI, Dockerfiles, observability, backups, deploy docs |
| 12 | Release readiness | Full E2E run and honest readiness report |

## Sequencing notes

- `packages/engine` logic (parsers, SSRF, classifier, risk) is written test-first because it
  carries the highest correctness and security risk.
- The API exposes read models that the web and mobile apps consume; UI never computes
  business metrics itself.
- External credentials (GitHub App, SMTP, Expo push) are optional at boot: features that need
  them report "not configured" rather than failing or faking results.
