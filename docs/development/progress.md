# Progress Log

Read this file first when resuming work.

## Status by milestone

| # | Milestone | Status |
| - | --- | --- |
| 0 | Assessment & planning | ✅ Done |
| 1 | Monorepo foundation | ✅ Done (api, worker, packages). Website + mobile scaffolded in M4 |
| 2 | Infrastructure | ✅ Compose (Postgres 17, Redis 7, Mailpit), Prisma 7 migrations, seed, health checks |
| 3 | Identity & organizations | ✅ Auth, RBAC, invitations, audit log, tenant guard |
| 4 | Frontend foundations | ✅ Website (marketing + dashboard) and mobile app, wired to the API |
| 5 | Projects & GitHub | ✅ Backend (API + worker). UI in M4 |
| 6 | Dependency discovery | ✅ npm + PyPI parsers, scan reconciliation, manual deps |
| 7 | Health monitoring | ✅ Scheduler, SSRF-safe checks, classifier, metrics, provider status |
| 8 | Security intelligence | ✅ OSV ingestion + dedup, optional GHSA REST, package metadata/deprecation |
| 9 | Risk & impact | ✅ Correlation → incidents, impact analysis, explainable risk snapshots |
| 10 | Notifications | ✅ Backend: email (SMTP), Expo push, in-app, preferences, dedup. Browser UI in M4 |
| 11 | Production hardening | ✅ Images built and run, restart verified. CI not yet green (unpushed fix) |
| 12 | Release readiness | ⏳ Report written: `docs/release/release-readiness.md` |

Backend milestones 5–10 were implemented before the frontends because the UIs must consume
real API data; frontends are built next against the finished API.

## Test status (executed 2026-11-28; latest in the release-readiness report)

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
- Web Push (service worker + VAPID) not implemented; browser notifications will use the
  Notification API while the dashboard is open.
- Windows dev quirk: argon2's install hook reports failure (looks for node-gyp) but the bundled
  win32-x64 prebuild loads fine. Linux containers use linux-x64 prebuilds.
- Rate limiting is disabled when `NODE_ENV=test`; storage is Redis-backed in other envs.

## Session 1 additions (2026-11-28, later)

- Website: production build OK (26 routes). Playwright E2E against the live stack: all
  marketing and dashboard tests passed (desktop + mobile viewport), including a new-user
  journey with a real worker health check, SSRF rejection shown in the UI, and seeded data.
  The contact test runs desktop-only because that endpoint is limited to 5/hour/IP by design.
- Mobile: tsc clean, expo-doctor 20/20, `expo export` for android/ios/web succeeds (Hermes
  bytecode), `expo prebuild --platform android` succeeds. Web target verified with Playwright
  against the live API (`MOBILE_WEB_URL`, gated spec).
- Not done: native Android compile (no JDK/Android SDK on this machine) and iOS build
  (requires macOS or EAS Build). `eas.json` is provided.
- Resilience observed: Docker restarted mid-session; API and worker reconnected to Postgres
  and Redis automatically without a process restart.

## Blocker, resolved 2026-12-03 (Docker runs again, data kept)

Drive C: has 0 bytes free. Docker Desktop's storage went read-only, so container builds and
runs fail with "read-only file system". The API image built once successfully before this;
running it was not verified. All dev processes were stopped. Resolve by freeing space on C:
(or moving Docker Desktop's disk image to D:), then restart Docker Desktop.

### Update 2026-11-29

Disk space was freed (C: 15.1 GB free), but Docker Desktop 4.100.1 now fails to start: the
engine panics in bbolt (`assertion failed: Page expected to be: 12, but self identifies as 0`).
The last write before the crash was containerd's metadata DB
(`/var/lib/desktop-containerd/daemon/io.containerd.metadata.v1.bolt/meta.db`), which was
corrupted while the disk was full. This DB indexes all images/snapshots (including other
projects'). Docker Desktop only offers "Reset to factory defaults", which would delete all
images, containers and volumes, so no repair was attempted without the owner's decision.
A byte-size-verified backup of Docker's data disk was taken with Docker stopped:
`D:\docker-backup-2026-11-29\docker_data.vhdx` (13,553,893,376 bytes). Image builds, container
runs and the release-readiness report remain pending.

## Design system and UI redesign (2026-12-03)

- "Load Path" design language: tokens, components and every website screen redesigned. See
  `docs/design/design-system.md`.
- Verified with fixtures: `e2e/design.spec.ts` (screens x widths x themes x states, axe WCAG
  2.1 AA, interactions). Docker recovered during the session, so
  `dashboard.spec.ts` (3/3) and `marketing.spec.ts` were also run against the live Compose stack.
- Mobile app redesigned in Load Path (2026-12-04): projects, dependencies, notifications and
  organization screens added; tablet rail and two-column layouts; offline and stale-data states.
  Checked through the web target with fixtures (`e2e/mobile-design.spec.ts`, needs
  `MOBILE_WEB_URL`). **Not** checked on Android or iOS devices or emulators.
- Password reset and email verification: API, website pages and mobile request screen. API
  integration tests pass and `e2e/email-links.spec.ts` passes against the live stack and Mailpit.
  Verification does **not** restrict unconfirmed accounts; left unchanged on purpose and flagged as a
  production release decision in `docs/release/release-readiness.md`.
- Empty test packages: `@di/config` and `@di/api-client` hold security- and session-relevant
  logic, so they got real tests rather than `passWithNoTests`. Root `pnpm test` runs packages one at
  a time because the API and worker suites share a test database.
- CI: last run failed at "Generate ephemeral secrets"; `edb8861` targets it but is not pushed, so later
  CI steps have never run.

- Dependencies: overrides for cross-spawn, effect and shell-quote advisories; Expo patch updates.

## Next actions

1. Review and commit; push; confirm the first green GitHub Actions run.
2. Native builds and a device pass (Android, iOS).
3. Verify against a real GitHub App; then Web Push and non-Statuspage providers (optional).
