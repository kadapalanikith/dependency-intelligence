import { focusManager, QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import * as SecureStore from 'expo-secure-store';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { ApiError, createApiClient } from '@di/api-client';
import type { AuthTokensDto, OrganizationDto, UserDto } from '@di/shared-types';

export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

const RT_KEY = 'di.refreshToken';
const ORG_KEY = 'di.orgId';

/**
 * Native: refresh token in the OS keychain/keystore (expo-secure-store), access token in memory.
 * Web build: no secure storage exists, so tokens stay in memory only (sign-in per page load).
 */
const store = {
  get: (k: string) => (Platform.OS === 'web' ? Promise.resolve(null) : SecureStore.getItemAsync(k)),
  set: (k: string, v: string) => (Platform.OS === 'web' ? Promise.resolve() : SecureStore.setItemAsync(k, v)),
  del: (k: string) => (Platform.OS === 'web' ? Promise.resolve() : SecureStore.deleteItemAsync(k)),
};

let accessToken: string | null = null;
let refreshToken: string | null = null;
let inflight: Promise<string | null> | null = null;
let onSignedOut: () => void = () => {};

async function persist(t: AuthTokensDto) {
  accessToken = t.accessToken;
  if (t.refreshToken) {
    refreshToken = t.refreshToken;
    await store.set(RT_KEY, t.refreshToken);
  }
}

async function clearTokens() {
  accessToken = null;
  refreshToken = null;
  await store.del(RT_KEY);
}

async function refresh(): Promise<string | null> {
  inflight ??= (async () => {
    try {
      refreshToken ??= await store.get(RT_KEY);
      if (!refreshToken) return null;
      const t = await api.auth.refresh(refreshToken);
      await persist(t);
      return t.accessToken;
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        await clearTokens();
        onSignedOut();
      }
      return null;
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

export const api = createApiClient({ baseUrl: API_URL, client: 'mobile', getAccessToken: () => accessToken, refresh });

export const errorMessage = (e: unknown) =>
  e instanceof ApiError ? (e.problem.errors?.[0]?.message ?? e.problem.detail ?? e.problem.title) : 'Network error. Check your connection.';

interface SessionValue {
  /** `offline`: a stored session exists but the server could not be reached to use it. */
  status: 'loading' | 'authenticated' | 'anonymous' | 'offline';
  orgState: 'loading' | 'ready' | 'none' | 'error';
  /** Retry whatever start-up step failed. */
  retry(): void;
  user: UserDto | null;
  signIn(email: string, password: string): Promise<void>;
  register(name: string, email: string, password: string): Promise<void>;
  signOut(): Promise<void>;
  orgs: OrganizationDto[];
  org: OrganizationDto | null;
  orgId: string;
  selectOrg(id: string): void;
  refetchOrgs(): void;
}
const Ctx = createContext<SessionValue | null>(null);

export const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 20_000, retry: (n, e) => !(e instanceof ApiError && e.status < 500) && n < 2 } },
});

function SessionInner({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<SessionValue['status']>('loading');
  const [user, setUser] = useState<UserDto | null>(null);
  const [selected, setSelected] = useState<string | null>(null);

  const start = useCallback(async () => {
    setStatus('loading');
    try {
      setSelected(await store.get(ORG_KEY));
      const t = await refresh();
      // A missing token is not proof of being signed out: only the server's 401 clears the stored one.
      if (!t) return setStatus(refreshToken ? 'offline' : 'anonymous');
      setUser(await api.auth.me());
      setStatus('authenticated');
    } catch {
      setStatus(refreshToken ? 'offline' : 'anonymous');
    }
  }, []);

  useEffect(() => {
    onSignedOut = () => {
      setUser(null);
      setStatus('anonymous');
      queryClient.clear();
    };
    void start();
    // Refresh stale screens when the app returns to the foreground.
    const sub = AppState.addEventListener('change', (st) => { if (Platform.OS !== 'web') focusManager.setFocused(st === 'active'); });
    return () => sub.remove();
  }, [start]);

  const orgsQ = useQuery({ queryKey: ['orgs'], queryFn: () => api.organizations.list(), enabled: status === 'authenticated' });
  const orgs = orgsQ.data ?? [];
  const org = orgs.find((o) => o.id === selected) ?? orgs[0] ?? null;

  const signIn = useCallback(async (email: string, password: string) => {
    const t = await api.auth.login({ email, password });
    await persist(t);
    setUser(t.user);
    setStatus('authenticated');
  }, []);
  const register = useCallback(async (name: string, email: string, password: string) => {
    const t = await api.auth.register({ name, email, password });
    await persist(t);
    setUser(t.user);
    setStatus('authenticated');
  }, []);
  const signOut = useCallback(async () => {
    await api.auth.logout(refreshToken ?? undefined).catch(() => undefined);
    await clearTokens();
    queryClient.clear();
    setUser(null);
    setStatus('anonymous');
  }, []);

  const value = useMemo<SessionValue>(
    () => ({
      status,
      orgState: org ? 'ready' : orgsQ.data ? 'none' : orgsQ.isError || orgsQ.fetchStatus === 'paused' ? 'error' : 'loading',
      retry: () => void (status === 'offline' ? start() : orgsQ.refetch()),
      user,
      signIn,
      register,
      signOut,
      orgs,
      org,
      orgId: org?.id ?? '',
      selectOrg: (id) => {
        setSelected(id);
        void store.set(ORG_KEY, id);
        void queryClient.invalidateQueries();
      },
      refetchOrgs: () => void orgsQ.refetch(),
    }),
    [status, user, signIn, register, signOut, start, orgs, org, orgsQ],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function SessionProvider({ children }: { children: React.ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>
      <SessionInner>{children}</SessionInner>
    </QueryClientProvider>
  );
}

export function useSession() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSession outside provider');
  return v;
}
