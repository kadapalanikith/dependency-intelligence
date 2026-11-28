'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button, buttonClass, FormError } from '@/components/ui';
import { api, errorMessage, useSession } from '@/lib/session';

export default function InvitePage() {
  const { token } = useParams<{ token: string }>();
  const { status, user } = useSession();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const next = encodeURIComponent(`/invite/${token}`);

  if (status === 'loading') return <div className="skeleton h-40" />;
  return (
    <div className="rounded-lg border border-line bg-surface p-6">
      <h1 className="text-lg font-semibold">Join an organization</h1>
      {status === 'anonymous' ? (
        <>
          <p className="mt-2 text-[13px] text-muted">Sign in or create an account with the email address the invitation was sent to.</p>
          <div className="mt-5 flex gap-2">
            <Link className={buttonClass()} href={`/login?next=${next}`}>Sign in</Link>
            <Link className={buttonClass({ variant: 'secondary' })} href={`/register?next=${next}`}>Create account</Link>
          </div>
        </>
      ) : (
        <>
          <p className="mt-2 text-[13px] text-muted">Signed in as <span className="font-medium text-fg">{user?.email}</span>.</p>
          <div className="mt-4">
            <FormError message={error} />
          </div>
          <Button
            className="mt-4 w-full"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setError(null);
              try {
                const org = await api.organizations.acceptInvitation(token);
                localStorage.setItem('di-org', org.id);
                router.replace('/dashboard');
              } catch (e) {
                setError(errorMessage(e));
                setBusy(false);
              }
            }}
          >
            Accept invitation
          </Button>
        </>
      )}
    </div>
  );
}
