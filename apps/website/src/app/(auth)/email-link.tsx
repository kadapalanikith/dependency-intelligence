'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { forgotPasswordSchema, passwordSchema } from '@di/validation';
import { Button, buttonClass, Field, FormError, Input } from '@/components/ui';
import { api, errorMessage } from '@/lib/session';

/**
 * Tokens arrive in the URL fragment, which is never sent to a server, and are removed from the
 * address bar as soon as they are read. Null until read, '' when the link carries none.
 */
function useFragmentToken() {
  const [token, setToken] = useState<string | null>(null);
  useEffect(() => {
    const found = window.location.hash.slice(1); // read now: the next line clears it
    setToken((prev) => prev ?? found);
    window.history.replaceState(null, '', window.location.pathname);
  }, []);
  return token;
}

const Title = ({ children }: { children: string }) => <h1 className="display text-[28px]">{children}</h1>;
const Note = ({ children }: { children: React.ReactNode }) => <p className="mt-2 text-sm text-muted" role="status">{children}</p>;
const ToSignIn = () => <p className="mt-6 text-[13px]"><Link className="text-accent underline underline-offset-2" href="/login">Back to sign in</Link></p>;

export function ForgotPassword() {
  const [sent, setSent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (sent)
    return (
      <div>
        <Title>Check your email</Title>
        <Note>If an account exists for <span className="font-medium text-fg">{sent}</span>, a reset link is on its way. It works once and expires in one hour.</Note>
        <ToSignIn />
      </div>
    );
  return (
    <div>
      <Title>Reset your password</Title>
      <p className="mt-2 text-sm text-muted">We will email you a link to choose a new one.</p>
      <form
        className="mt-7 space-y-4"
        noValidate
        onSubmit={async (e) => {
          e.preventDefault();
          const parsed = forgotPasswordSchema.safeParse(Object.fromEntries(new FormData(e.currentTarget)));
          if (!parsed.success) return setError('Enter a valid email address');
          setBusy(true);
          setError(null);
          try {
            await api.auth.forgotPassword(parsed.data.email);
            setSent(parsed.data.email);
          } catch (err) {
            setError(errorMessage(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        <FormError message={error} />
        <Field label="Email" htmlFor="email">
          <Input id="email" name="email" type="email" autoComplete="email" required />
        </Field>
        <Button type="submit" className="w-full" size="lg" disabled={busy}>Email me a link</Button>
      </form>
      <ToSignIn />
    </div>
  );
}

export function ResetPassword() {
  const token = useFragmentToken();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  if (token === null) return <div className="skeleton h-40" aria-busy="true" />;
  if (done)
    return (
      <div>
        <Title>Password changed</Title>
        <Note>You have been signed out on every device. Sign in with your new password.</Note>
        <Link className={buttonClass({ className: 'mt-6' })} href="/login">Sign in</Link>
      </div>
    );
  if (!token)
    return (
      <div>
        <Title>This link is incomplete</Title>
        <Note>Open the link from the email again, or ask for a new one.</Note>
        <Link className={buttonClass({ className: 'mt-6' })} href="/forgot-password">Ask for a new link</Link>
      </div>
    );
  return (
    <div>
      <Title>Choose a new password</Title>
      <p className="mt-2 text-sm text-muted">Changing it signs you out everywhere.</p>
      <form
        className="mt-7 space-y-4"
        noValidate
        onSubmit={async (e) => {
          e.preventDefault();
          const parsed = passwordSchema.safeParse(new FormData(e.currentTarget).get('password'));
          if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? 'Check the password');
          setBusy(true);
          setError(null);
          try {
            await api.auth.resetPassword(token, parsed.data);
            setDone(true);
          } catch (err) {
            setError(errorMessage(err));
            setBusy(false);
          }
        }}
      >
        <FormError message={error} />
        <Field label="New password" htmlFor="password" hint="At least 12 characters.">
          <Input id="password" name="password" type="password" autoComplete="new-password" required />
        </Field>
        <Button type="submit" className="w-full" size="lg" disabled={busy}>Change password</Button>
      </form>
      <p className="mt-6 text-[13px]"><Link className="text-accent underline underline-offset-2" href="/forgot-password">Ask for a new link</Link></p>
    </div>
  );
}

/** Confirms on a click, not on load, so mail scanners that open links cannot use the token up. */
export function VerifyEmail() {
  const token = useFragmentToken();
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle');
  const [error, setError] = useState<string | null>(null);
  if (token === null) return <div className="skeleton h-40" aria-busy="true" />;
  if (state === 'done')
    return (
      <div>
        <Title>Email confirmed</Title>
        <Note>Alerts and invitations will reach you at this address.</Note>
        <Link className={buttonClass({ className: 'mt-6' })} href="/dashboard">Open the dashboard</Link>
      </div>
    );
  return (
    <div>
      <Title>{token ? 'Confirm your email' : 'This link is incomplete'}</Title>
      <p className="mt-2 text-sm text-muted">{token ? 'One step and this address is yours.' : 'Open the link from the email again. You can ask for a new one in Settings.'}</p>
      <div className="mt-6 space-y-4">
        <FormError message={error} />
        {token ? (
          <Button
            size="lg"
            className="w-full"
            disabled={state === 'busy'}
            onClick={async () => {
              setState('busy');
              setError(null);
              try {
                await api.auth.verifyEmail(token);
                setState('done');
              } catch (err) {
                setError(errorMessage(err));
                setState('idle');
              }
            }}
          >
            Confirm email
          </Button>
        ) : (
          <Link className={buttonClass()} href="/dashboard/settings">Open Settings</Link>
        )}
      </div>
    </div>
  );
}
