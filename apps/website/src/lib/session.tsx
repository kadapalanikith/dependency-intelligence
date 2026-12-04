'use client';

import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { createApiClient, ApiError, type ApiClient } from '@di/api-client';
import type { OrganizationDto, UserDto } from '@di/shared-types';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

/**
 * Web session model: the refresh token lives in an HttpOnly cookie (set by the API through
 * the same-origin /api/v1 proxy) and is never readable by JavaScript. The short-lived access
 * token is kept in memory only.
 */
let accessToken: string | null = null;
let refreshing: Promise<string | null> | null = null;

async function refreshAccessToken(): Promise<string | null> {
  // Single-flight: concurrent 401s share one refresh (rotation would otherwise trip reuse detection).
  refreshing ??= (async () => {
    try {
      const res = await fetch('/api/v1/auth/refresh', { method: 'POST', headers: { 'x-client': 'web', 'content-type': 'application/json' }, body: '{}', credentials: 'include' });
      if (!res.ok) return (accessToken = null);
      const body = await res.json();
      accessToken = body.accessToken;
      return accessToken;
    } catch {
      return (accessToken = null);
    } finally {
      setTimeout(() => (refreshing = null), 0);
    }
  })();
  return refreshing;
}

export const api: ApiClient = createApiClient({
  baseUrl: '/api/v1',
  client: 'web',
  getAccessToken: () => accessToken,
  refresh: refreshAccessToken,
});

export const setAccessToken = (t: string | null) => (accessToken = t);
export const errorMessage = (e: unknown) =>
  e instanceof ApiError ? (e.problem.errors?.[0] ? `${e.problem.errors[0].path}: ${e.problem.errors[0].message}` : (e.problem.detail ?? e.problem.title)) : 'Something went wrong. Please try again.';

interface SessionValue {
  status: 'loading' | 'authenticated' | 'anonymous';
  user: UserDto | null;
  setUser(u: UserDto | null): void;
  signOut(): Promise<void>;
}
const SessionCtx = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { staleTime: 15_000, retry: (n, e) => !(e instanceof ApiError && e.status < 500) && n < 2, refetchOnWindowFocus: true } } }),
  );
  const [user, setUser] = useState<UserDto | null>(null);
  const [status, setStatus] = useState<SessionValue['status']>('loading');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const t = accessToken ?? (await refreshAccessToken());
      if (!t) return !cancelled && setStatus('anonymous');
      try {
        const me = await api.auth.me();
        if (!cancelled) {
          setUser(me);
          setStatus('authenticated');
        }
      } catch {
        if (!cancelled) setStatus('anonymous');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const signOut = useCallback(async () => {
    await api.auth.logout().catch(() => undefined);
    accessToken = null;
    queryClient.clear();
    setUser(null);
    setStatus('anonymous');
  }, [queryClient]);

  const value = useMemo<SessionValue>(
    () => ({
      status,
      user,
      setUser: (u) => {
        setUser(u);
        setStatus(u ? 'authenticated' : 'anonymous');
      },
      signOut,
    }),
    [status, user, signOut],
  );
  return (
    <QueryClientProvider client={queryClient}>
      <SessionCtx.Provider value={value}>{children}</SessionCtx.Provider>
    </QueryClientProvider>
  );
}

export function useSession() {
  const v = useContext(SessionCtx);
  if (!v) throw new Error('useSession outside SessionProvider');
  return v;
}

// ---------------------------------------------------------------------------
// Current organization
// ---------------------------------------------------------------------------

const ORG_KEY = 'di-org';
interface OrgValue {
  orgs: OrganizationDto[];
  org: OrganizationDto | null;
  orgId: string;
  loading: boolean;
  error: Error | null;
  select(id: string): void;
  refetch(): void;
}
const OrgCtx = createContext<OrgValue | null>(null);

export function OrgProvider({ children }: { children: React.ReactNode }) {
  const q = useQuery({ queryKey: ['orgs'], queryFn: () => api.organizations.list() });
  const [selected, setSelected] = useState<string | null>(null);
  useEffect(() => {
    try {
      setSelected(localStorage.getItem(ORG_KEY));
    } catch {
      /* storage unavailable */
    }
  }, []);
  const orgs = q.data ?? [];
  const org = orgs.find((o) => o.id === selected) ?? orgs[0] ?? null;
  const value: OrgValue = {
    orgs,
    org,
    orgId: org?.id ?? '',
    loading: q.isLoading,
    error: q.data ? null : q.error,
    select: (id) => {
      setSelected(id);
      try {
        localStorage.setItem(ORG_KEY, id);
      } catch {
        /* ignore */
      }
    },
    refetch: () => void q.refetch(),
  };
  return <OrgCtx.Provider value={value}>{children}</OrgCtx.Provider>;
}

export function useOrg() {
  const v = useContext(OrgCtx);
  if (!v) throw new Error('useOrg outside OrgProvider');
  return v;
}

export const canWrite = (role?: string) => role === 'OWNER' || role === 'ADMIN' || role === 'MEMBER';
export const canAdmin = (role?: string) => role === 'OWNER' || role === 'ADMIN';
