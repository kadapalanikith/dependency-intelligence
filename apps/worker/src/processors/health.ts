import { classifyHealth, safeFetch, type ProviderSignal } from '@di/engine';
import type { CheckOutcome, HealthCheckJob } from '@di/shared-types';
import type { WorkerContext } from '../context.js';

/**
 * Scheduler tick: enqueue a check for every enabled service whose interval has elapsed.
 * Job ids include the interval slot, so overlapping ticks or restarts never double-check.
 */
export async function enqueueDueChecks(ctx: WorkerContext): Promise<number> {
  const due = await ctx.prisma.$queryRaw<{ id: string; intervalSeconds: number }[]>`
    SELECT id, "intervalSeconds" FROM "Service"
    WHERE "monitoringEnabled" = true AND endpoint IS NOT NULL
      AND ("lastCheckedAt" IS NULL OR "lastCheckedAt" + make_interval(secs => "intervalSeconds" - 5) <= now())
    LIMIT 5000`;
  const now = Date.now();
  await Promise.all(
    due.map((s) => ctx.enqueue.healthCheck({ serviceId: s.id }, { jobId: `hc-${s.id}-${Math.floor(now / (s.intervalSeconds * 1000))}` })),
  );
  return due.length;
}

export async function providerSignal(ctx: WorkerContext, providerSlug: string | null): Promise<ProviderSignal> {
  if (!providerSlug) return { activeIncident: false, maintenanceInProgress: false };
  const active = await ctx.prisma.providerIncident.findMany({
    where: { provider: { slug: providerSlug }, status: { in: ['INVESTIGATING', 'IDENTIFIED', 'MONITORING', 'IN_PROGRESS'] } },
    include: { provider: { select: { name: true } } },
    orderBy: { startedAt: 'desc' },
  });
  const incident = active.find((a) => !a.isMaintenance);
  const maintenance = active.find((a) => a.isMaintenance && a.status === 'IN_PROGRESS');
  const label = incident ?? maintenance;
  return {
    activeIncident: !!incident,
    maintenanceInProgress: !!maintenance,
    ...(label ? { label: `${label.provider.name}: ${label.title}` } : {}),
  };
}

/** Run one safe HTTP check, store the observation, re-classify and record transitions. */
export async function runHealthCheck(ctx: WorkerContext, job: HealthCheckJob) {
  const s = await ctx.prisma.service.findUnique({ where: { id: job.serviceId } });
  if (!s || !s.monitoringEnabled || !s.endpoint) return { skipped: true };

  const r = await safeFetch(s.endpoint, {
    method: s.checkMethod,
    timeoutMs: s.timeoutMs,
    allowedPorts: ctx.env.MONITOR_ALLOWED_PORTS.map(Number).filter(Number.isInteger),
    allowPrivateNetworks: ctx.env.MONITOR_ALLOW_PRIVATE_NETWORKS,
  });
  let outcome: CheckOutcome = r.outcome;
  if (outcome === 'SUCCESS' && (r.httpStatus! < s.expectedStatusMin || r.httpStatus! > s.expectedStatusMax)) outcome = 'HTTP_ERROR';

  const now = new Date();
  await ctx.prisma.healthCheck.create({
    data: { organizationId: s.organizationId, serviceId: s.id, checkedAt: now, outcome, httpStatus: r.httpStatus, latencyMs: r.latencyMs, error: r.error },
  });

  const recent = await ctx.prisma.healthCheck.findMany({
    where: { serviceId: s.id },
    orderBy: { checkedAt: 'desc' },
    take: 10,
    select: { checkedAt: true, outcome: true, httpStatus: true, latencyMs: true },
  });
  const c = classifyHealth(recent, s, await providerSignal(ctx, s.providerSlug));

  if (c.status !== s.status) {
    await ctx.prisma.$transaction([
      ctx.prisma.service.update({ where: { id: s.id }, data: { status: c.status, statusReason: c.reason, statusChangedAt: now, lastCheckedAt: now } }),
      ctx.prisma.serviceStatusChange.create({ data: { organizationId: s.organizationId, serviceId: s.id, fromStatus: s.status, toStatus: c.status, reason: c.reason, at: now } }),
    ]);
    ctx.log.info({ serviceId: s.id, from: s.status, to: c.status, reason: c.reason }, 'service status changed');
    await ctx.enqueue.correlation({ type: 'SERVICE_STATUS', organizationId: s.organizationId, serviceId: s.id });
  } else {
    await ctx.prisma.service.update({ where: { id: s.id }, data: { lastCheckedAt: now, statusReason: c.reason } });
  }
  return { outcome, status: c.status };
}

/** Retention: keep 90 days of raw observations. */
export async function pruneObservations(ctx: WorkerContext) {
  const r = await ctx.prisma.healthCheck.deleteMany({ where: { checkedAt: { lt: new Date(Date.now() - 90 * 86_400_000) } } });
  return r.count;
}
