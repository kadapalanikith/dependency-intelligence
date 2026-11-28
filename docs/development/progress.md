# Progress Log

Read this file first when resuming work.

## Status by milestone

| # | Milestone | Status |
| - | --- | --- |
| 0 | Assessment & planning | ✅ Done |
| 1 | Monorepo foundation | ✅ Done (api, worker, packages). Website + mobile scaffolded in M4 |
| 2 | Infrastructure | ✅ Compose (Postgres 17, Redis 7, Mailpit), Prisma 7 migrations, seed, health checks |
| 3 | Identity & organizations | ✅ Auth, RBAC, invitations, audit log, tenant guard |
| 4 | Frontend foundations | ⏳ Next |
| 5 | Projects & GitHub | ✅ Backend (API + worker). UI in M4 |
| 6 | Dependency discovery | ✅ npm + PyPI parsers, scan reconciliation, manual deps |
| 7 | Health monitoring | ✅ Scheduler, SSRF-safe checks, classifier, metrics, provider status |
| 8 | Security intelligence | ✅ OSV ingestion + dedup, optional GHSA REST, package metadata/deprecation |
| 9 | Risk & impact | ✅ Correlation → incidents, impact analysis, explainable risk snapshots |
| 10 | Notifications | ✅ Backend: email (SMTP), Expo push, in-app, preferences, dedup. Browser UI in M4 |
| 11 | Production hardening | ⏳ |
| 12 | Release readiness | ⏳ |

Backend milestones 5–10 were implemented before the frontends because the UIs must consume
real API data; frontends are built next against the finished API.

## Test status (executed 2026-11-28)

| Suite | Command | Result |
| --- | --- | --- |
| engine unit | `pnpm --filter @di/engine test` | 149 passed |
| API integration (real Postgres + Redis) | `pnpm --filter @di/api test:integration` | 43 passed |
| worker integration (real Postgres + Redis + BullMQ) | `pnpm --filter @di/worker test` | 11 passed |

Integration tests require `docker compose up -d` and the test database migrated:
`DATABASE_URL=$TEST_DATABASE_URL pnpm --filter @di/db migrate:deploy`.

## Live end-to-end verification (dev database, real external sources)

Running the worker against the seeded sample org produced, from real sources:
- 11/11 provider status feeds polled (743 provider incidents stored, 6 active at the time).
- Health checks of 4 real public endpoints, all classified HEALTHY with stored latencies.
- 81 OSV advisories ingested; findings for django 3.2.0 (38), lodash 4.17.20 (8),
  requests 2.25.0 (4), express 4.17.1 (2), request 2.88.2 (1). Severities from source data.
- 6 critical-vulnerability incidents + notifications; `request` flagged deprecated via npm.
- Explainable risk: Storefront 49 (ELEVATED), Payments API 51 (HIGH) with evidence lists.

## Bugs found and fixed during verification

- SSRF: trailing-dot hostnames (`localhost.`) bypassed the hostname deny-list (DNS check
  would still have blocked them). Fixed by normalising trailing dots.
- Risk jobs used a time-slot jobId; BullMQ ignores adds whose id matches a retained completed
  job, so recomputations after new findings were dropped (scores stuck at 0). Replaced with
  BullMQ debounce deduplication.
- Classifier: after an outage the flapping rule kept services DEGRADED for ~10 checks.
  Intermittent-failure rule now requires a failure in the last 3 checks (recovery needs 3
  consecutive passes, symmetric with confirmation).

## Known limitations / notes

- GitHub App flow is implemented but **not verified against a real GitHub App** (no
  credentials in this environment). Required env: `GITHUB_APP_ID`, `GITHUB_APP_SLUG`,
  `GITHUB_APP_PRIVATE_KEY`, `GITHUB_WEBHOOK_SECRET`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`.
  Scan logic is tested with an injected file source.
- Provider status: only Atlassian-Statuspage-compatible feeds (11 verified). AWS, Stripe,
  Datadog do not expose this API and are not supported yet.
- npm "last release" uses the registry document's `modified` time (abbreviated metadata).
- Email verification and password reset flows are not implemented yet (schema exists).
- Web Push (service worker + VAPID) not implemented; browser notifications will use the
  Notification API while the dashboard is open.
- Windows dev quirk: argon2's install hook reports failure (looks for node-gyp) but the bundled
  win32-x64 prebuild loads fine. Linux containers use linux-x64 prebuilds.
- Rate limiting is disabled when `NODE_ENV=test`; storage is Redis-backed in other envs.

## Next actions

1. M4: website (marketing + dashboard) and mobile app against the API.
2. M11: Dockerfiles, CI workflow, ops docs (deployment, backups).
3. M12: Playwright E2E, readiness report.
