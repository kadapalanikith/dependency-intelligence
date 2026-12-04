'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import { buttonClass, FormError, Panel } from '@/components/ui';
import { api, errorMessage, useOrg } from '@/lib/session';

/** GitHub App "Setup URL": GitHub redirects here with installation_id, state and an OAuth code. */
function Callback() {
  const params = useSearchParams();
  const { orgId } = useOrg();
  const [state, setState] = useState<'working' | 'done' | 'error'>('working');
  const [error, setError] = useState<string | null>(null);
  const ran = useRef(false);
  useEffect(() => {
    if (ran.current || !orgId) return;
    ran.current = true;
    const installationId = params.get('installation_id');
    const st = params.get('state');
    const code = params.get('code');
    if (!installationId || !st || !code) {
      setState('error');
      setError('GitHub did not return the expected parameters. Ensure the app requests user authorization during installation.');
      return;
    }
    api.github
      .completeInstall(orgId, installationId, st, code)
      .then(() => setState('done'))
      .catch((e) => {
        setState('error');
        setError(errorMessage(e));
      });
  }, [orgId, params]);
  return (
    <Panel className="mt-6" title="Connecting GitHub">
      {state === 'working' ? <p className="text-[13px] text-muted">Verifying the installation with GitHub…</p> : null}
      {state === 'done' ? <p className="text-[13px] text-ok">Connected. Link repositories to projects to start scanning.</p> : null}
      <FormError message={error} />
      {state !== 'working' ? <Link className={`${buttonClass({ variant: 'secondary' })} mt-4`} href="/dashboard/settings#github">Back to settings</Link> : null}
    </Panel>
  );
}

export default function Page() {
  return (
    <Suspense>
      <Callback />
    </Suspense>
  );
}
