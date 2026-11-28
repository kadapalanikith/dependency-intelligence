import { isActiveProviderStatus } from '@di/engine';
import type { CorrelationJob, NotificationEvent, Severity } from '@di/shared-types';
import type { WorkerContext } from '../context.js';

const hourSlot = () => new Date().toISOString().slice(0, 13);

/**
 * Turn raw signals into incidents with affected projects, and emit notifications.
 * `openKey` guarantees at most one open incident per subject per organization.
 */
export async function runCorrelation(ctx: WorkerContext, job: CorrelationJob) {
  if (job.type === 'SERVICE_STATUS' && job.serviceId) return correlateService(ctx, job.serviceId);
  if (job.type === 'FINDINGS' && job.organizationId && job.findingIds?.length) return correlateFindings(ctx, job.organizationId, job.findingIds);
  if (job.type === 'PROVIDER_INCIDENT' && job.providerIncidentId) return correlateProvider(ctx, job.providerIncidentId);
  return { skipped: true };
}

async function correlateService(ctx: WorkerContext, serviceId: string) {
  const s = await ctx.prisma.service.findUnique({ where: { id: serviceId }, include: { project: { select: { id: true, name: true } } } });
  if (!s) return { skipped: true };
  const openKey = `svc:${s.id}`;
  const open = await ctx.prisma.incident.findUnique({ where: { openKey } });
  const sev: Severity = s.environment === 'PRODUCTION' ? 'CRITICAL' : 'HIGH';
  const link = `/dashboard/monitoring?service=${s.id}`;
  const notify = (event: NotificationEvent, title: string, body: string, key: string) =>
    ctx.enqueue.notify({ organizationId: s.organizationId, event, title, body, link, dedupKey: key });

  if (s.status === 'CONFIRMED_OUTAGE') {
    if (!open) {
      const inc = await ctx.prisma.incident.create({
        data: {
          organizationId: s.organizationId, kind: 'OUTAGE', severity: sev, title: `${s.name} outage`, summary: s.statusReason, serviceId: s.id, openKey,
          projects: { create: { projectId: s.projectId } },
          events: { create: { type: 'OPENED', message: `Outage confirmed: ${s.statusReason}` } },
        },
      });
      await notify('SERVICE_OUTAGE', `${s.name} is down`, `${s.statusReason}. Project: ${s.project.name}.`, `incident:${inc.id}:OUTAGE`);
    } else if (open.kind !== 'OUTAGE') {
      await ctx.prisma.incident.update({
        where: { id: open.id },
        data: { kind: 'OUTAGE', severity: sev, title: `${s.name} outage`, events: { create: { type: 'ESCALATED', message: `Escalated to confirmed outage: ${s.statusReason}` } } },
      });
      await notify('SERVICE_OUTAGE', `${s.name} is down`, `${s.statusReason}. Project: ${s.project.name}.`, `incident:${open.id}:OUTAGE`);
    }
  } else if (s.status === 'DEGRADED' || s.status === 'SUSPECTED_OUTAGE') {
    if (!open) {
      const inc = await ctx.prisma.incident.create({
        data: {
          organizationId: s.organizationId, kind: 'DEGRADATION', severity: s.status === 'SUSPECTED_OUTAGE' ? 'HIGH' : 'MODERATE',
          title: `${s.name} ${s.status === 'SUSPECTED_OUTAGE' ? 'suspected outage' : 'degraded'}`, summary: s.statusReason, serviceId: s.id, openKey,
          projects: { create: { projectId: s.projectId } },
          events: { create: { type: 'OPENED', message: s.statusReason ?? s.status } },
        },
      });
      await notify('SERVICE_DEGRADED', `${s.name} is ${s.status === 'SUSPECTED_OUTAGE' ? 'possibly down' : 'degraded'}`, `${s.statusReason}. Project: ${s.project.name}.`, `incident:${inc.id}:DEGRADED`);
    } else {
      await ctx.prisma.incidentEvent.create({ data: { incidentId: open.id, type: 'STATUS', message: `${s.status}: ${s.statusReason}` } });
    }
  } else if (s.status === 'MAINTENANCE') {
    if (open) await ctx.prisma.incidentEvent.create({ data: { incidentId: open.id, type: 'MAINTENANCE', message: s.statusReason ?? 'Provider maintenance' } });
  } else if (s.status === 'HEALTHY' && open) {
    await ctx.prisma.incident.update({
      where: { id: open.id },
      data: { status: 'RESOLVED', resolvedAt: new Date(), openKey: null, events: { create: { type: 'RESOLVED', message: 'Checks passing again' } } },
    });
    if (open.kind === 'OUTAGE') await notify('SERVICE_RECOVERED', `${s.name} recovered`, `Checks are passing again. Project: ${s.project.name}.`, `incident:${open.id}:RECOVERED`);
  }
  await ctx.enqueue.risk({ organizationId: s.organizationId, projectIds: [s.projectId] });
  return { status: s.status };
}

async function correlateFindings(ctx: WorkerContext, organizationId: string, findingIds: string[]) {
  const findings = await ctx.prisma.finding.findMany({
    where: { id: { in: findingIds }, organizationId, resolvedAt: null, notifiedAt: null },
    include: { advisory: true, dependency: { include: { package: true, project: { select: { id: true, name: true } } } } },
  });
  const byAdvisory = new Map<string, typeof findings>();
  for (const f of findings) byAdvisory.set(f.advisoryId, [...(byAdvisory.get(f.advisoryId) ?? []), f]);

  for (const [advisoryId, group] of byAdvisory) {
    const a = group[0]!.advisory;
    const urgent = a.malicious || a.severity === 'CRITICAL';
    if (!urgent) continue; // lower severities are surfaced in the inventory and risk score, not paged
    const projects = new Map(group.map((f) => [f.dependency.project.id, f.dependency.project.name]));
    const pkgs = [...new Set(group.map((f) => `${f.dependency.package.name}@${f.dependency.version}`))];
    const openKey = `adv:${organizationId}:${advisoryId}`;
    const existing = await ctx.prisma.incident.findUnique({ where: { openKey } });
    const title = a.malicious ? `Malicious package: ${pkgs[0]}` : `Critical vulnerability ${a.sourceId} in ${pkgs[0]}`;
    if (!existing) {
      await ctx.prisma.incident.create({
        data: {
          organizationId, kind: 'VULNERABILITY', severity: a.malicious ? 'CRITICAL' : a.severity, title, summary: a.summary, advisoryId, openKey,
          projects: { create: [...projects.keys()].map((projectId) => ({ projectId })) },
          events: { create: { type: 'OPENED', message: `Detected in ${pkgs.join(', ')}` } },
        },
      });
    } else {
      for (const projectId of projects.keys()) {
        await ctx.prisma.incidentProject.upsert({ where: { incidentId_projectId: { incidentId: existing.id, projectId } }, create: { incidentId: existing.id, projectId }, update: {} });
      }
    }
    await ctx.enqueue.notify({
      organizationId,
      event: a.malicious ? 'MALICIOUS_PACKAGE' : 'CRITICAL_VULNERABILITY',
      title,
      body: `${a.summary ?? a.sourceId}. Affects ${[...projects.values()].join(', ')}.`,
      link: `/dashboard/vulnerabilities/${a.id}`,
      dedupKey: `advisory:${advisoryId}`,
    });
    await ctx.prisma.finding.updateMany({ where: { id: { in: group.map((f) => f.id) } }, data: { notifiedAt: new Date() } });
  }
  return { advisories: byAdvisory.size };
}

async function correlateProvider(ctx: WorkerContext, providerIncidentId: string) {
  const pi = await ctx.prisma.providerIncident.findUnique({ where: { id: providerIncidentId }, include: { provider: true } });
  if (!pi) return { skipped: true };
  const services = await ctx.prisma.service.findMany({ where: { providerSlug: pi.provider.slug }, select: { id: true, organizationId: true, projectId: true, name: true } });
  const byOrg = new Map<string, typeof services>();
  for (const s of services) byOrg.set(s.organizationId, [...(byOrg.get(s.organizationId) ?? []), s]);
  const active = isActiveProviderStatus(pi.status);

  for (const [organizationId, svcs] of byOrg) {
    const openKey = `prov:${organizationId}:${pi.id}`;
    const existing = await ctx.prisma.incident.findUnique({ where: { openKey } });
    if (active && !existing && !pi.isMaintenance) {
      const projectIds = [...new Set(svcs.map((s) => s.projectId))];
      const inc = await ctx.prisma.incident.create({
        data: {
          organizationId, kind: 'PROVIDER', severity: pi.impact === 'critical' ? 'CRITICAL' : pi.impact === 'major' ? 'HIGH' : 'MODERATE',
          title: `${pi.provider.name}: ${pi.title}`, summary: `Provider-reported (${pi.status.toLowerCase()}). ${pi.description ?? ''}`.trim(),
          providerIncidentId: pi.id, openKey,
          projects: { create: projectIds.map((projectId) => ({ projectId })) },
          events: { create: { type: 'OPENED', message: `Reported by ${pi.provider.name} status page` } },
        },
      });
      await ctx.enqueue.notify({
        organizationId, event: 'PROVIDER_INCIDENT', title: `${pi.provider.name} reports: ${pi.title}`,
        body: `Affects services: ${svcs.map((s) => s.name).join(', ')}. Source: ${pi.provider.homepage}`,
        link: `/dashboard/incidents/${inc.id}`, dedupKey: `provider:${pi.id}`,
      });
    } else if (existing && active) {
      await ctx.prisma.incidentEvent.create({ data: { incidentId: existing.id, type: 'PROVIDER_UPDATE', message: `Provider status: ${pi.status.toLowerCase()}` } });
    } else if (existing && !active) {
      await ctx.prisma.incident.update({
        where: { id: existing.id },
        data: { status: 'RESOLVED', resolvedAt: pi.resolvedAt ?? new Date(), openKey: null, events: { create: { type: 'RESOLVED', message: `${pi.provider.name} marked the incident ${pi.status.toLowerCase()}` } } },
      });
    }
    // Re-check linked services so the classifier sees the provider signal promptly.
    for (const s of svcs) await ctx.enqueue.healthCheck({ serviceId: s.id }, { jobId: `prov-${s.id}-${hourSlot()}-${pi.status}` });
    await ctx.enqueue.risk({ organizationId });
  }
  return { organizations: byOrg.size };
}
