'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback } from 'react';

/** Table state (filters, sort, page) lives in the URL so views are shareable and survive reloads. */
export function useUrlState<K extends string>(defaults: Record<K, string>) {
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const state = Object.fromEntries(Object.entries(defaults).map(([k, v]) => [k, params.get(k) ?? v])) as Record<K, string>;
  const set = useCallback(
    (patch: Partial<Record<K, string>>, resetPage = true) => {
      const next = new URLSearchParams(params.toString());
      for (const [k, v] of Object.entries(patch) as [string, string | undefined][]) {
        if (!v || v === (defaults as Record<string, string>)[k]) next.delete(k);
        else next.set(k, v);
      }
      if (resetPage && !('page' in patch)) next.delete('page');
      router.replace(`${path}${next.size ? `?${next}` : ''}`, { scroll: false });
    },
    [params, router, path, defaults],
  );
  return [state, set] as const;
}
