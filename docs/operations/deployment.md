# Deployment & Operations

> Status (2026-12-04): all three images build and run locally, restart included. **The CI pipeline has
> not yet passed on GitHub** (see `docs/release/release-readiness.md`).

## Images

| Image | Dockerfile | Command |
| --- | --- | --- |
| API | `infra/docker/Dockerfile.service` (`APP=api`) | `node dist/main.js` (port 4000) |
| Worker | `infra/docker/Dockerfile.service` (`APP=worker`) | `node dist/main.js` (health on 4100) |
| Website | `infra/docker/Dockerfile.website` | Next.js standalone server (port 3000) |

Run `pnpm db:migrate` (Prisma `migrate deploy`) as a one-off task before rolling out a new API
version. Never run `migrate dev` against shared environments.

Environment variables are documented in `.env.example`. In AWS, store secrets in Secrets
Manager and inject them into ECS task definitions. PEM values may be provided with `\n`
escapes; Docker `--env-file` cannot parse multi-line or quoted PEMs, so use the orchestrator's
secret injection instead.

## AWS reference topology

- ECS Fargate services: `api` (behind ALB, `/api/*`), `website` (ALB default), `worker`
  (no inbound traffic). Run ≥2 API tasks; the worker is safe to scale horizontally
  (BullMQ locks jobs; schedulers are idempotent upserts).
- RDS PostgreSQL 17 Multi-AZ; ElastiCache Redis 7 (`maxmemory-policy noeviction`, required by BullMQ).
- Worker subnet egress: allow 80/443 to the internet; deny RFC1918, 169.254.0.0/16 and
  `fd00::/8` at the security group / network firewall level (defence in depth for SSRF).
- Health checks: API `GET /api/v1/health` (readiness) and `/api/v1/health/live`; worker `GET :4100/health`.
- Set `TRUST_PROXY=true` behind the ALB, `COOKIE_SECURE=true`, `SWAGGER_ENABLED=false` unless docs are required.

## Backups & recovery

- RDS automated backups with 14–35 day retention and point-in-time recovery; take a manual
  snapshot before every migration.
- Restore drill (quarterly): restore the latest snapshot to a new instance, point a staging
  API at it, run `GET /api/v1/health` and the integration test suite against it.
- Redis holds only queues and rate-limit counters; it can be rebuilt empty. Repeatable
  schedules are re-created on worker start; in-flight jobs are retried.
- Health-check observations older than 90 days are pruned automatically.

## Observability

- Structured JSON logs (pino) with request ids; secrets and tokens redacted.
- Recommended alarms: API 5xx rate, readiness failures, worker `/health` failures,
  BullMQ failed-job count per queue, provider poll `lastError` set for >30 min.
