# Release readiness

As of 2026-12-04, uncommitted working tree on `main`. Verdict: **ready for a staging deployment, not
for production or app stores.** See Blockers.

## Classification

| Area | State | Evidence or gap |
|---|---|---|
| Website (Load Path) | Implemented and verified | 162 design/axe tests on the container build, live dashboard + marketing E2E, screenshots reviewed |
| API, worker, monitoring, advisories, risk | Implemented and verified | 49 API + 11 worker integration, 149 engine tests, live stack |
| Password reset | Implemented and verified | `email-links.spec.ts` live: delivered mail, sessions revoked, old password and used link refused |
| Email verification | Implemented and verified | Same spec. Advisory only: unverified accounts are not restricted |
| Mobile app, web target | Implemented and verified | 122 fixture tests, plus sign-in to advisory against the live API |
| Mobile app, native | Implemented but not verified | Android/iOS bundles export, expo-doctor 20/20. Never run on a device or emulator |
| Native Android/iOS builds | Blocked | No JDK/Android SDK/macOS or EAS account here |
| Expo push | Implemented but not verified | Needs an EAS project and a device |
| GitHub App | Implemented but not verified | No credentials; scan logic tested with an injected source |
| Web Push | Not implemented | Dashboard notifications only while open |
| AWS, Stripe, Datadog status feeds | Not implemented | No Statuspage API; own checks still cover these services |
| GitHub Actions | Implemented but not verified | Last run failed on secrets; later steps have never run there |
| Production deployment | Implemented but not verified | Images run locally; nothing hosted, no TLS/backups exercised |

## Tests (2026-12-04)

| Suite | Result |
|---|---|
| `pnpm test`: config 7, api-client 10, engine 149, api 49, worker 11 | 226 passed |
| `design.spec.ts` | 162 passed |
| `mobile-design.spec.ts` | 122 passed |
| `mobile-web.spec.ts`, `email-links.spec.ts`, dashboard, marketing (live) | passed |
| Typecheck, lint | 0 errors, 3 lint warnings |
| `pnpm audit --prod --audit-level high` | clean (2 moderate) |

**Unexplained failure:** one API integration test failed once while Docker was building images. Its
name was not captured; eight consecutive reruns passed. Likely load-related, but not proven.

## Infrastructure

All three images build and run; migrations apply (2, none unfinished); API, worker, website,
Postgres, Redis and Mailpit are healthy. Restarting Redis, API and worker together recovered to
healthy with no error-level logs. `prisma:error ... Organization_slug_key` in API logs is a handled
slug collision. Provider polls logged `fetch failed` once during a network interruption.

## Security

- Email tokens: 32 random bytes, stored hashed, single use, expiring, capped per account, in the URL fragment;
  the forgot-password response is constant. The raw link sits in the Redis job for at most 1 hour.
- Two critical (cross-spawn, shell-quote) and two high (effect, shell-quote) advisories, all in
  build tooling, fixed by `overrides` in `pnpm-workspace.yaml`.
- No external penetration test has been done.

## Known limitations

- Expo push tokens are not deregistered on sign-out (no API).
- Offline launch, safe areas, font scaling, VoiceOver/TalkBack unverified on devices.
- `eas.json` preview uses a placeholder API URL.
- `pg` warns about concurrent `client.query()`; must be resolved before pg 9.

## Open production release decisions

- **Email verification is not enforced.** Confirmation links work end to end, but an account that never
  confirms its address can still sign in and use every feature. This is deliberately left unchanged for
  now. Before a production release, decide whether unverified accounts should be restricted (and which
  actions: inviting members, receiving notification email, creating organizations) or whether advisory
  verification is acceptable.

## Blockers

1. Push, and get a green CI run.
2. Native builds and a device pass on each platform.
3. A real GitHub App, SMTP provider and hosting environment.

## Test data in the development database (kept)

- Users: `docker-e2e-1836@example.com` and eight `e2e-<digits>@example.com`, created by E2E runs.
- Organizations: `container-org`, `e2e-org`, `e2e-org-5b4eea`, `e2e-org-94caf9`, `e2e-org-47a4a6`.
- Three contact messages from "E2E Tester". Seed data (`demo@example.com`, `sample-org`) is not test debris.
