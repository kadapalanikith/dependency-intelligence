'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { loginSchema, registerSchema } from '@di/validation';
import { Button, Field, FormError, Input } from '@/components/ui';
import { api, errorMessage, setAccessToken, useSession } from '@/lib/session';

/** Only allow same-site relative redirects after sign-in (prevents open redirects). */
const safeNext = (n: string | null) => (n && n.startsWith('/') && !n.startsWith('//') ? n : '/dashboard');

export function AuthForm({ mode }: { mode: 'login' | 'register' }) {
  const router = useRouter();
  const params = useSearchParams();
  const { setUser } = useSession();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    const parsed = mode === 'login' ? loginSchema.safeParse(f) : registerSchema.safeParse(f);
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? 'Check the form');
    setBusy(true);
    try {
      const res = mode === 'login' ? await api.auth.login(parsed.data as never) : await api.auth.register(parsed.data as never);
      setAccessToken(res.accessToken);
      setUser(res.user);
      router.replace(safeNext(params.get('next')));
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <div>
      <h1 className="display text-[28px]">{mode === 'login' ? 'Sign in' : 'Create your account'}</h1>
      <p className="mt-2 text-sm text-muted">{mode === 'login' ? 'Welcome back.' : 'Free for small teams. No credit card.'}</p>
      <form onSubmit={onSubmit} className="mt-7 space-y-4" noValidate>
        <FormError message={error} />
        {mode === 'register' ? (
          <Field label="Name" htmlFor="name">
            <Input id="name" name="name" autoComplete="name" required />
          </Field>
        ) : null}
        <Field label="Email" htmlFor="email">
          <Input id="email" name="email" type="email" autoComplete="email" required />
        </Field>
        <Field label="Password" htmlFor="password" hint={mode === 'register' ? 'At least 12 characters.' : undefined}>
          <Input id="password" name="password" type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required />
        </Field>
        <Button type="submit" className="w-full" size="lg" disabled={busy}>
          {busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}
        </Button>
      </form>
      <p className="mt-6 text-[13px] text-muted">
        {mode === 'login' ? (
          <>
            <Link className="mb-3 block text-accent underline underline-offset-2" href="/forgot-password">Forgot your password?</Link>
            New here? <Link className="text-accent underline underline-offset-2" href={`/register${params.get('next') ? `?next=${encodeURIComponent(params.get('next')!)}` : ''}`}>Create an account</Link>
          </>
        ) : (
          <>
            Already have an account? <Link className="text-accent underline underline-offset-2" href={`/login${params.get('next') ? `?next=${encodeURIComponent(params.get('next')!)}` : ''}`}>Sign in</Link>
          </>
        )}
      </p>
    </div>
  );
}
