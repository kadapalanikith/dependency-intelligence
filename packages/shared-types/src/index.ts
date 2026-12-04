/**
 * Domain constants and API response contracts shared by the API, worker, web and mobile apps.
 * Enum values mirror the Prisma schema in packages/db.
 */

export const ROLES = ['OWNER', 'ADMIN', 'MEMBER', 'VIEWER'] as const;
export type Role = (typeof ROLES)[number];

/** Higher number = more privilege. */
export const ROLE_RANK: Record<Role, number> = { VIEWER: 0, MEMBER: 1, ADMIN: 2, OWNER: 3 };

export const hasRole = (actual: Role, required: Role): boolean =>
  ROLE_RANK[actual] >= ROLE_RANK[required];

export const ECOSYSTEMS = ['npm', 'PyPI'] as const;
export type Ecosystem = (typeof ECOSYSTEMS)[number];

export const DEPENDENCY_SOURCES = ['SCAN', 'MANUAL'] as const;
export type DependencySource = (typeof DEPENDENCY_SOURCES)[number];

export const SERVICE_CATEGORIES = [
  'PAYMENTS',
  'AI',
  'CLOUD',
  'DATABASE',
  'CACHE',
  'EMAIL',
  'AUTH',
  'STORAGE',
  'MESSAGING',
  'MONITORING',
  'API',
  'OTHER',
] as const;
export type ServiceCategory = (typeof SERVICE_CATEGORIES)[number];

export const ENVIRONMENTS = ['PRODUCTION', 'STAGING', 'DEVELOPMENT', 'OTHER'] as const;
export type Environment = (typeof ENVIRONMENTS)[number];

export const HEALTH_STATUSES = [
  'HEALTHY',
  'DEGRADED',
  'SUSPECTED_OUTAGE',
  'CONFIRMED_OUTAGE',
  'UNKNOWN',
  'MAINTENANCE',
] as const;
export type HealthStatus = (typeof HEALTH_STATUSES)[number];

/** Outcome of a single HTTP observation. */
export const CHECK_OUTCOMES = [
  'SUCCESS',
  'HTTP_ERROR',
  'TIMEOUT',
  'DNS_FAILURE',
  'TLS_FAILURE',
  'CONNECTION_FAILURE',
  'BLOCKED',
] as const;
export type CheckOutcome = (typeof CHECK_OUTCOMES)[number];

export const HTTP_CHECK_METHODS = ['GET', 'HEAD'] as const;
export type HttpCheckMethod = (typeof HTTP_CHECK_METHODS)[number];

export const SEVERITIES = ['CRITICAL', 'HIGH', 'MODERATE', 'LOW', 'UNRATED'] as const;
export type Severity = (typeof SEVERITIES)[number];

export const SEVERITY_RANK: Record<Severity, number> = {
  UNRATED: 0,
  LOW: 1,
  MODERATE: 2,
  HIGH: 3,
  CRITICAL: 4,
};

export const INCIDENT_STATUSES = ['OPEN', 'MONITORING', 'RESOLVED'] as const;
export type IncidentStatus = (typeof INCIDENT_STATUSES)[number];

export const INCIDENT_KINDS = ['OUTAGE', 'DEGRADATION', 'VULNERABILITY', 'PROVIDER', 'DEPRECATION'] as const;
export type IncidentKind = (typeof INCIDENT_KINDS)[number];

export const PROVIDER_INCIDENT_STATUSES = [
  'INVESTIGATING',
  'IDENTIFIED',
  'MONITORING',
  'RESOLVED',
  'SCHEDULED',
  'IN_PROGRESS',
  'COMPLETED',
  'UNKNOWN',
] as const;
export type ProviderIncidentStatus = (typeof PROVIDER_INCIDENT_STATUSES)[number];

export const SCAN_STATUSES = ['QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED'] as const;
export type ScanStatus = (typeof SCAN_STATUSES)[number];

export const NOTIFICATION_EVENTS = [
  'SERVICE_OUTAGE',
  'SERVICE_DEGRADED',
  'SERVICE_RECOVERED',
  'CRITICAL_VULNERABILITY',
  'MALICIOUS_PACKAGE',
  'PROVIDER_INCIDENT',
  'DEPENDENCY_DEPRECATED',
] as const;
export type NotificationEvent = (typeof NOTIFICATION_EVENTS)[number];

export const NOTIFICATION_CHANNELS = ['EMAIL', 'PUSH', 'IN_APP'] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

// ---------------------------------------------------------------------------
// Response contracts
// ---------------------------------------------------------------------------

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  detail?: string;
  errors?: { path: string; message: string }[];
}

export interface UserDto {
  id: string;
  email: string;
  name: string;
  emailVerified: boolean;
  createdAt: string;
}

export interface AuthTokensDto {
  accessToken: string;
  accessTokenExpiresAt: string;
  /** Only returned to native clients (`X-Client: mobile`). Web receives an HttpOnly cookie. */
  refreshToken?: string;
  user: UserDto;
}

export interface OrganizationDto {
  id: string;
  name: string;
  slug: string;
  role: Role;
  createdAt: string;
}

export interface MemberDto {
  userId: string;
  email: string;
  name: string;
  role: Role;
  joinedAt: string;
}

export interface InvitationDto {
  id: string;
  email: string;
  role: Role;
  expiresAt: string;
  createdAt: string;
  acceptedAt: string | null;
  /** Present only in the response that creates the invitation, so it can be shared out of band. */
  token?: string;
}

export interface ProjectDto {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  createdAt: string;
  counts: { repositories: number; dependencies: number; services: number; openIncidents: number };
}

export interface RepositoryDto {
  id: string;
  fullName: string;
  defaultBranch: string;
  private: boolean;
  htmlUrl: string;
  projectId: string | null;
  lastScan: ScanDto | null;
}

export interface ScanDto {
  id: string;
  repositoryId: string;
  status: ScanStatus;
  trigger: 'MANUAL' | 'WEBHOOK' | 'INITIAL' | 'SCHEDULED';
  commitSha: string | null;
  filesScanned: string[];
  dependencyCount: number;
  error: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  createdAt: string;
}

export interface DependencyDto {
  id: string;
  projectId: string;
  projectName: string;
  ecosystem: Ecosystem;
  name: string;
  installedVersion: string | null;
  declaredConstraint: string | null;
  direct: boolean | null;
  source: DependencySource;
  manifestPath: string | null;
  repositoryFullName: string | null;
  scanId: string | null;
  latestVersion: string | null;
  deprecated: boolean;
  vulnerabilityCount: number;
  maxSeverity: Severity | null;
  updatedAt: string;
}

export interface ServiceDto {
  id: string;
  projectId: string;
  projectName: string;
  name: string;
  category: ServiceCategory;
  environment: Environment;
  endpoint: string | null;
  documentationUrl: string | null;
  providerSlug: string | null;
  monitoringEnabled: boolean;
  checkMethod: HttpCheckMethod;
  intervalSeconds: number;
  timeoutMs: number;
  expectedStatusMin: number;
  expectedStatusMax: number;
  degradedLatencyMs: number;
  status: HealthStatus;
  statusReason: string | null;
  lastCheckedAt: string | null;
  createdAt: string;
}

export interface HealthCheckDto {
  id: string;
  checkedAt: string;
  outcome: CheckOutcome;
  httpStatus: number | null;
  latencyMs: number | null;
  error: string | null;
}

export interface ServiceMetricsDto {
  windowHours: number;
  sampleCount: number;
  uptimePercent: number | null;
  failureRatePercent: number | null;
  avgLatencyMs: number | null;
  p50LatencyMs: number | null;
  p95LatencyMs: number | null;
  /** Null when fewer than 100 successful samples exist. */
  p99LatencyMs: number | null;
  series: { bucketStart: string; avgLatencyMs: number | null; checks: number; failures: number }[];
}

export interface AdvisoryDto {
  id: string;
  sourceId: string;
  source: 'OSV' | 'GHSA';
  aliases: string[];
  summary: string | null;
  details: string | null;
  severity: Severity;
  cvssScore: number | null;
  cvssVector: string | null;
  malicious: boolean;
  publishedAt: string | null;
  modifiedAt: string | null;
  withdrawnAt: string | null;
  references: { type: string; url: string }[];
  ingestedAt: string;
}

export interface VulnerabilityFindingDto {
  advisory: AdvisoryDto;
  ecosystem: Ecosystem;
  packageName: string;
  installedVersion: string;
  affectedRanges: string[];
  patchedVersions: string[];
  dependencyId: string;
  projectId: string;
  projectName: string;
  repositoryFullName: string | null;
}

export interface IncidentDto {
  id: string;
  kind: IncidentKind;
  status: IncidentStatus;
  severity: Severity;
  title: string;
  summary: string | null;
  serviceId: string | null;
  advisoryId: string | null;
  providerIncidentId: string | null;
  openedAt: string;
  resolvedAt: string | null;
  affectedProjects: { id: string; name: string }[];
  events?: { id: string; at: string; type: string; message: string }[];
}

export interface ProviderIncidentDto {
  id: string;
  providerSlug: string;
  providerName: string;
  externalId: string;
  title: string;
  status: ProviderIncidentStatus;
  impact: string | null;
  components: string[];
  startedAt: string;
  resolvedAt: string | null;
  url: string | null;
  source: string;
}

export interface RiskFactorDto {
  key: string;
  label: string;
  points: number;
  evidence: string;
}

export interface ProjectRiskDto {
  projectId: string;
  projectName: string;
  score: number;
  level: 'LOW' | 'GUARDED' | 'ELEVATED' | 'HIGH' | 'SEVERE';
  factors: RiskFactorDto[];
  computedAt: string;
  previousScore: number | null;
}

export interface ImpactDto {
  subject: { type: 'ADVISORY' | 'PACKAGE' | 'PROVIDER_INCIDENT' | 'SERVICE'; id: string; label: string };
  projects: {
    id: string;
    name: string;
    repositories: string[];
    installedVersions: string[];
    services: { id: string; name: string; environment: Environment }[];
  }[];
}

export interface OverviewDto {
  projects: number;
  dependencies: number;
  services: number;
  servicesByStatus: Record<HealthStatus, number>;
  vulnerabilitiesBySeverity: Record<Severity, number>;
  openIncidents: number;
  activeProviderIncidents: number;
  topRisks: ProjectRiskDto[];
  recentIncidents: IncidentDto[];
}

export interface NotificationDto {
  id: string;
  event: NotificationEvent;
  title: string;
  body: string;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationPreferenceDto {
  event: NotificationEvent;
  email: boolean;
  push: boolean;
  inApp: boolean;
}

export interface AuditLogDto {
  id: string;
  actorEmail: string | null;
  action: string;
  targetType: string;
  targetId: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface GitHubStatusDto {
  configured: boolean;
  appSlug: string | null;
  installations: { id: string; accountLogin: string; accountType: string; createdAt: string }[];
}

// ---------------------------------------------------------------------------
// Background job contracts (API enqueues, worker consumes)
// ---------------------------------------------------------------------------

export const QUEUES = {
  healthCheck: 'health-check',
  repoScan: 'repo-scan',
  vulnSync: 'vuln-sync',
  packageMetadata: 'package-metadata',
  providerStatus: 'provider-status',
  correlation: 'correlation',
  risk: 'risk',
  notifications: 'notifications',
} as const;
export type QueueName = (typeof QUEUES)[keyof typeof QUEUES];

export interface HealthCheckJob {
  serviceId: string;
}
export interface RepoScanJob {
  scanId: string;
}
export interface VulnSyncJob {
  /** Specific package ids to (re)check; omitted = all packages due for a refresh. */
  packageIds?: string[];
}
export interface PackageMetadataJob {
  packageIds?: string[];
}
export interface ProviderStatusJob {
  providerSlug?: string;
}
export interface CorrelationJob {
  type: 'SERVICE_STATUS' | 'FINDINGS' | 'PROVIDER_INCIDENT';
  organizationId?: string;
  serviceId?: string;
  providerIncidentId?: string;
  findingIds?: string[];
}
export interface RiskJob {
  organizationId: string;
  projectIds?: string[];
}
export interface NotificationJob {
  organizationId: string;
  event: NotificationEvent;
  title: string;
  body: string;
  link?: string;
  /** Subject + transition, e.g. `service:abc:CONFIRMED_OUTAGE:2026-11-28T10`. */
  dedupKey: string;
  /** Limit recipients (default: all org members). */
  userIds?: string[];
}
/** One-off transactional email (invitations etc.), sent on the notifications queue. */
export interface TransactionalEmailJob {
  kind: 'transactional';
  to: string;
  subject: string;
  text: string;
}

export * from './present.js';
