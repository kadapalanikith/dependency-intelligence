import type { ProviderIncidentStatus } from '@di/shared-types';

/**
 * Providers whose official status pages expose the Atlassian Statuspage v2 JSON API
 * (`/api/v2/incidents.json`, `/api/v2/scheduled-maintenances.json`). Each base URL was checked
 * to return valid Statuspage JSON at implementation time; verified 2026-11-28 (AWS, Stripe and Datadog do not expose this API and are not yet supported).
 */
export interface ProviderDefinition {
  slug: string;
  name: string;
  baseUrl: string;
  format: 'statuspage_v2';
  homepage: string;
}

export const PROVIDERS: ProviderDefinition[] = [
  { slug: 'github', name: 'GitHub', baseUrl: 'https://www.githubstatus.com', format: 'statuspage_v2', homepage: 'https://www.githubstatus.com' },
  { slug: 'cloudflare', name: 'Cloudflare', baseUrl: 'https://www.cloudflarestatus.com', format: 'statuspage_v2', homepage: 'https://www.cloudflarestatus.com' },
  { slug: 'npm', name: 'npm Registry', baseUrl: 'https://status.npmjs.org', format: 'statuspage_v2', homepage: 'https://status.npmjs.org' },
  { slug: 'anthropic', name: 'Anthropic (Claude)', baseUrl: 'https://status.claude.com', format: 'statuspage_v2', homepage: 'https://status.claude.com' },
  { slug: 'openai', name: 'OpenAI', baseUrl: 'https://status.openai.com', format: 'statuspage_v2', homepage: 'https://status.openai.com' },
  { slug: 'twilio', name: 'Twilio / SendGrid', baseUrl: 'https://status.twilio.com', format: 'statuspage_v2', homepage: 'https://status.twilio.com' },
  { slug: 'digitalocean', name: 'DigitalOcean', baseUrl: 'https://status.digitalocean.com', format: 'statuspage_v2', homepage: 'https://status.digitalocean.com' },
  { slug: 'sentry', name: 'Sentry', baseUrl: 'https://status.sentry.io', format: 'statuspage_v2', homepage: 'https://status.sentry.io' },
  { slug: 'supabase', name: 'Supabase', baseUrl: 'https://status.supabase.com', format: 'statuspage_v2', homepage: 'https://status.supabase.com' },
  { slug: 'vercel', name: 'Vercel', baseUrl: 'https://www.vercel-status.com', format: 'statuspage_v2', homepage: 'https://www.vercel-status.com' },
  { slug: 'atlassian', name: 'Atlassian (Bitbucket, Jira)', baseUrl: 'https://status.atlassian.com', format: 'statuspage_v2', homepage: 'https://status.atlassian.com' },
];

interface SpIncident {
  id: string;
  name: string;
  status: string;
  impact?: string | null;
  created_at: string;
  started_at?: string | null;
  resolved_at?: string | null;
  updated_at?: string | null;
  scheduled_for?: string | null;
  scheduled_until?: string | null;
  shortlink?: string | null;
  components?: { name: string }[];
  incident_updates?: { body: string; created_at: string; status: string }[];
}

export interface NormalizedProviderIncident {
  externalId: string;
  title: string;
  status: ProviderIncidentStatus;
  impact: string | null;
  components: string[];
  startedAt: Date;
  resolvedAt: Date | null;
  description: string | null;
  url: string | null;
  isMaintenance: boolean;
}

const STATUS_MAP: Record<string, ProviderIncidentStatus> = {
  investigating: 'INVESTIGATING',
  identified: 'IDENTIFIED',
  monitoring: 'MONITORING',
  resolved: 'RESOLVED',
  postmortem: 'RESOLVED',
  scheduled: 'SCHEDULED',
  in_progress: 'IN_PROGRESS',
  verifying: 'IN_PROGRESS',
  completed: 'COMPLETED',
};

export function normalizeStatuspage(json: unknown, kind: 'incidents' | 'scheduled_maintenances'): NormalizedProviderIncident[] {
  const list = (json as Record<string, unknown>)?.[kind];
  if (!Array.isArray(list)) throw new Error(`Unexpected Statuspage payload: missing "${kind}" array`);
  return (list as SpIncident[]).filter((i) => i && typeof i.id === 'string').map((i) => {
    const latest = i.incident_updates?.[0];
    return {
      externalId: i.id,
      title: String(i.name ?? '').slice(0, 300),
      status: STATUS_MAP[i.status] ?? 'UNKNOWN',
      impact: i.impact ?? null,
      components: (i.components ?? []).map((c) => c.name).slice(0, 50),
      startedAt: new Date(i.started_at ?? i.scheduled_for ?? i.created_at),
      resolvedAt: i.resolved_at ? new Date(i.resolved_at) : null,
      description: latest?.body?.slice(0, 4000) ?? null,
      url: i.shortlink ?? null,
      isMaintenance: kind === 'scheduled_maintenances',
    };
  });
}

export const isActiveProviderStatus = (s: ProviderIncidentStatus) =>
  s === 'INVESTIGATING' || s === 'IDENTIFIED' || s === 'MONITORING' || s === 'IN_PROGRESS';
