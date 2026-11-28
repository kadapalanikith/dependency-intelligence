# Product Requirements — Dependency Intelligence

## Promise

Know everything your applications depend on, detect when something becomes risky, and
understand exactly which projects are affected.

## Users

| Persona | Primary need |
| --- | --- |
| Engineering manager | Which projects carry risk right now, and is it getting better? |
| Platform / DevOps engineer | Inventory of services and packages; outage detection; impact radius |
| Application developer | What in *my* repo is vulnerable and what version fixes it? |
| Security engineer | Advisory coverage, malicious-release alerts, audit trail |

## Scope — first release

1. **Organizations** — create, invite (email token), roles `OWNER`, `ADMIN`, `MEMBER`, `VIEWER`;
   strict data isolation.
2. **Projects** — group repositories, packages and services.
3. **GitHub** — GitHub App install, repository selection, scan, re-scan, scan history,
   disconnect; push webhooks trigger re-scan.
4. **Dependency discovery** — npm (`package.json`, `package-lock.json`,
   `npm-shrinkwrap.json`, `pnpm-lock.yaml`, `yarn.lock`) and PyPI (`requirements.txt`,
   `pyproject.toml`, `poetry.lock`). Name, installed version, declared constraint,
   direct/transitive (when determinable), source file, scan provenance. Manual dependencies.
5. **Service registry** — manual registration of external services with category, endpoint,
   environment, monitoring config, docs URL.
6. **Health monitoring** — safe HTTP checks, history, uptime, avg/p50/p95/p99 latency, failure
   rate, classification `HEALTHY | DEGRADED | SUSPECTED_OUTAGE | CONFIRMED_OUTAGE | UNKNOWN | MAINTENANCE`.
7. **Provider status** — official status APIs (Atlassian Statuspage-format feeds for providers
   that publish them, e.g. GitHub, OpenAI, Stripe-style pages) normalized; clearly labelled
   "Provider reported".
8. **Vulnerabilities** — OSV and GitHub Security Advisories; severity only from source data;
   dedup by alias; malicious-package advisories (`MAL-*`) flagged.
9. **Package changes** — latest version, deprecation, major-version gap as a breaking-change
   indicator. No automatic updates.
10. **Impact analysis** — affected projects / repositories / installed versions / services.
11. **Risk** — explainable per-project indicators listing contributing evidence and change history.
12. **Notifications** — email, Expo push, browser (web push / in-page), preferences, dedup.

## Non-goals (first release)

- Outage *prediction* (needs validated historical data).
- Automatic dependency upgrades or PRs.
- Ecosystems beyond npm and PyPI.
- SSO/SAML, MFA (planned).
- Authenticated or mutating (POST) health checks.

## Success metrics

- Time from advisory publication (OSV `modified`) to customer alert < 1 hour.
- False confirmed-outage rate < 1% of confirmed incidents (measured via user feedback).
- Time to first inventory after GitHub connect < 5 minutes.

## Honesty rules (product principles)

- Never infer that a service is in use from source text alone.
- Never fabricate severity; show "Unrated" when the source has none.
- Risk indicators are prioritisation aids, not security guarantees — the UI states this.
- Sample data is labelled as such.
