import type * as T from '@di/shared-types';
import type {
  CreateInvitationInput,
  CreateManualDependencyInput,
  CreateOrganizationInput,
  CreateProjectInput,
  CreateServiceInput,
  LoginInput,
  RegisterInput,
  UpdateServiceInput,
} from '@di/validation';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly problem: T.ProblemDetails,
  ) {
    super(problem.detail ?? problem.title);
  }
}

export interface ApiClientOptions {
  /** e.g. `/api/v1` on web (same-origin rewrite) or `https://api.example.com/api/v1` on mobile. */
  baseUrl: string;
  /** Client kind. `mobile` receives refresh tokens in the body; `web` uses HttpOnly cookies. */
  client: 'web' | 'mobile';
  getAccessToken: () => string | null;
  /** Called on 401; should refresh and return the new access token, or null if signed out. */
  refresh: () => Promise<string | null>;
  fetch?: typeof fetch;
}

type Query = Record<string, string | number | boolean | undefined | null>;

const qs = (q?: Query) => {
  if (!q) return '';
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== null && v !== '') p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : '';
};

export function createApiClient(opts: ApiClientOptions) {
  const f = opts.fetch ?? globalThis.fetch.bind(globalThis);

  async function raw<R>(method: string, path: string, body?: unknown, retry = true): Promise<R> {
    const headers: Record<string, string> = { accept: 'application/json', 'x-client': opts.client };
    const token = opts.getAccessToken();
    if (token) headers.authorization = `Bearer ${token}`;
    if (body !== undefined) headers['content-type'] = 'application/json';
    const res = await f(`${opts.baseUrl}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: opts.client === 'web' ? 'include' : 'omit',
    });
    if (res.status === 401 && retry && !path.startsWith('/auth/')) {
      const next = await opts.refresh();
      if (next) return raw<R>(method, path, body, false);
    }
    if (res.status === 204 || res.status === 202) return undefined as R;
    const text = await res.text();
    let data: unknown;
    try {
      data = text ? JSON.parse(text) : undefined;
    } catch (e) {
      // Gateways answer errors in HTML; only a malformed success is unexpected.
      if (res.ok) throw e;
    }
    if (!res.ok) {
      throw new ApiError(res.status, (data as T.ProblemDetails | undefined) ?? { type: 'about:blank', title: res.statusText, status: res.status });
    }
    return data as R;
  }

  const get = <R>(p: string, q?: Query) => raw<R>('GET', `${p}${qs(q)}`);
  const post = <R>(p: string, b?: unknown) => raw<R>('POST', p, b ?? {});
  const patch = <R>(p: string, b: unknown) => raw<R>('PATCH', p, b);
  const put = <R>(p: string, b: unknown) => raw<R>('PUT', p, b);
  const del = (p: string) => raw<void>('DELETE', p);
  const org = (orgId: string) => `/orgs/${encodeURIComponent(orgId)}`;

  return {
    raw,
    auth: {
      register: (b: RegisterInput) => raw<T.AuthTokensDto>('POST', '/auth/register', b),
      login: (b: LoginInput) => raw<T.AuthTokensDto>('POST', '/auth/login', b),
      refresh: (refreshToken?: string) =>
        raw<T.AuthTokensDto>('POST', '/auth/refresh', refreshToken ? { refreshToken } : {}, false),
      logout: (refreshToken?: string) => raw<void>('POST', '/auth/logout', refreshToken ? { refreshToken } : {}, false),
      me: () => get<T.UserDto>('/auth/me'),
      updateProfile: (name: string) => patch<T.UserDto>('/auth/me', { name }),
      changePassword: (currentPassword: string, newPassword: string) =>
        post<void>('/auth/change-password', { currentPassword, newPassword }),
      forgotPassword: (email: string) => post<void>('/auth/forgot-password', { email }),
      resetPassword: (token: string, password: string) => post<void>('/auth/reset-password', { token, password }),
      verifyEmail: (token: string) => post<void>('/auth/verify-email', { token }),
      resendVerification: () => post<void>('/auth/resend-verification'),
    },
    organizations: {
      list: () => get<T.OrganizationDto[]>('/orgs'),
      create: (b: CreateOrganizationInput) => post<T.OrganizationDto>('/orgs', b),
      get: (orgId: string) => get<T.OrganizationDto>(org(orgId)),
      update: (orgId: string, name: string) => patch<T.OrganizationDto>(org(orgId), { name }),
      remove: (orgId: string) => del(org(orgId)),
      overview: (orgId: string) => get<T.OverviewDto>(`${org(orgId)}/overview`),
      members: (orgId: string) => get<T.MemberDto[]>(`${org(orgId)}/members`),
      updateMember: (orgId: string, userId: string, role: T.Role) =>
        patch<T.MemberDto>(`${org(orgId)}/members/${userId}`, { role }),
      removeMember: (orgId: string, userId: string) => del(`${org(orgId)}/members/${userId}`),
      invitations: (orgId: string) => get<T.InvitationDto[]>(`${org(orgId)}/invitations`),
      invite: (orgId: string, b: CreateInvitationInput) => post<T.InvitationDto>(`${org(orgId)}/invitations`, b),
      revokeInvitation: (orgId: string, id: string) => del(`${org(orgId)}/invitations/${id}`),
      acceptInvitation: (token: string) => post<T.OrganizationDto>('/invitations/accept', { token }),
      auditLog: (orgId: string, q?: Query) => get<T.Paginated<T.AuditLogDto>>(`${org(orgId)}/audit-logs`, q),
    },
    projects: {
      list: (orgId: string) => get<T.ProjectDto[]>(`${org(orgId)}/projects`),
      create: (orgId: string, b: CreateProjectInput) => post<T.ProjectDto>(`${org(orgId)}/projects`, b),
      get: (orgId: string, id: string) => get<T.ProjectDto>(`${org(orgId)}/projects/${id}`),
      update: (orgId: string, id: string, b: { name?: string; description?: string | null }) =>
        patch<T.ProjectDto>(`${org(orgId)}/projects/${id}`, b),
      remove: (orgId: string, id: string) => del(`${org(orgId)}/projects/${id}`),
      risk: (orgId: string, id: string) => get<T.ProjectRiskDto & { history: { score: number; computedAt: string }[] }>(`${org(orgId)}/projects/${id}/risk`),
    },
    dependencies: {
      list: (orgId: string, q?: Query) => get<T.Paginated<T.DependencyDto>>(`${org(orgId)}/dependencies`, q),
      get: (orgId: string, id: string) =>
        get<T.DependencyDto & { findings: T.VulnerabilityFindingDto[]; otherProjects: { id: string; name: string; version: string | null }[] }>(
          `${org(orgId)}/dependencies/${id}`,
        ),
      create: (orgId: string, b: CreateManualDependencyInput) => post<T.DependencyDto>(`${org(orgId)}/dependencies`, b),
      update: (orgId: string, id: string, b: { installedVersion?: string | null; declaredConstraint?: string | null }) =>
        patch<T.DependencyDto>(`${org(orgId)}/dependencies/${id}`, b),
      remove: (orgId: string, id: string) => del(`${org(orgId)}/dependencies/${id}`),
    },
    services: {
      list: (orgId: string, q?: Query) => get<T.ServiceDto[]>(`${org(orgId)}/services`, q),
      get: (orgId: string, id: string) => get<T.ServiceDto>(`${org(orgId)}/services/${id}`),
      create: (orgId: string, b: CreateServiceInput) => post<T.ServiceDto>(`${org(orgId)}/services`, b),
      update: (orgId: string, id: string, b: UpdateServiceInput) => patch<T.ServiceDto>(`${org(orgId)}/services/${id}`, b),
      remove: (orgId: string, id: string) => del(`${org(orgId)}/services/${id}`),
      checks: (orgId: string, id: string, q?: Query) => get<T.HealthCheckDto[]>(`${org(orgId)}/services/${id}/checks`, q),
      metrics: (orgId: string, id: string, hours = 24) =>
        get<T.ServiceMetricsDto>(`${org(orgId)}/services/${id}/metrics`, { hours }),
      checkNow: (orgId: string, id: string) => post<{ queued: true }>(`${org(orgId)}/services/${id}/check`),
      providers: () => get<{ slug: string; name: string; homepage: string }[]>('/providers'),
    },
    incidents: {
      list: (orgId: string, q?: Query) => get<T.Paginated<T.IncidentDto>>(`${org(orgId)}/incidents`, q),
      get: (orgId: string, id: string) => get<T.IncidentDto>(`${org(orgId)}/incidents/${id}`),
      resolve: (orgId: string, id: string) => post<T.IncidentDto>(`${org(orgId)}/incidents/${id}/resolve`),
      providerIncidents: (orgId: string, q?: Query) =>
        get<T.ProviderIncidentDto[]>(`${org(orgId)}/provider-incidents`, q),
    },
    vulnerabilities: {
      list: (orgId: string, q?: Query) => get<T.Paginated<T.VulnerabilityFindingDto>>(`${org(orgId)}/vulnerabilities`, q),
      advisory: (orgId: string, advisoryId: string) =>
        get<{ advisory: T.AdvisoryDto; impact: T.ImpactDto }>(`${org(orgId)}/advisories/${advisoryId}`),
    },
    analytics: {
      risk: (orgId: string) => get<T.ProjectRiskDto[]>(`${org(orgId)}/risk`),
      trends: (orgId: string, days = 30) =>
        get<{ day: string; vulnerabilities: number; incidents: number; avgRisk: number | null }[]>(`${org(orgId)}/analytics/trends`, { days }),
    },
    github: {
      status: (orgId: string) => get<T.GitHubStatusDto>(`${org(orgId)}/github`),
      installUrl: (orgId: string) => get<{ url: string }>(`${org(orgId)}/github/install-url`),
      completeInstall: (orgId: string, installationId: string, state: string, code: string) =>
        post<{ ok: true }>(`${org(orgId)}/github/installations`, { installationId, state, code }),
      syncRepositories: (orgId: string) => post<{ repositories: number }>(`${org(orgId)}/github/sync`),
      repositories: (orgId: string) => get<T.RepositoryDto[]>(`${org(orgId)}/repositories`),
      linkRepository: (orgId: string, repoId: string, projectId: string | null) =>
        put<T.RepositoryDto>(`${org(orgId)}/repositories/${repoId}/project`, { projectId }),
      scan: (orgId: string, repoId: string) => post<T.ScanDto>(`${org(orgId)}/repositories/${repoId}/scans`),
      scans: (orgId: string, repoId: string) => get<T.ScanDto[]>(`${org(orgId)}/repositories/${repoId}/scans`),
      disconnect: (orgId: string, installationId: string) => del(`${org(orgId)}/github/installations/${installationId}`),
    },
    notifications: {
      list: (orgId: string, q?: Query) => get<T.Paginated<T.NotificationDto>>(`${org(orgId)}/notifications`, q),
      markRead: (orgId: string, id: string) => post<void>(`${org(orgId)}/notifications/${id}/read`),
      markAllRead: (orgId: string) => post<void>(`${org(orgId)}/notifications/read-all`),
      preferences: () => get<T.NotificationPreferenceDto[]>('/me/notification-preferences'),
      updatePreferences: (preferences: T.NotificationPreferenceDto[]) =>
        put<T.NotificationPreferenceDto[]>('/me/notification-preferences', { preferences }),
      registerPushToken: (token: string, platform: 'ios' | 'android' | 'web') =>
        post<void>('/me/push-tokens', { token, platform }),
    },
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
