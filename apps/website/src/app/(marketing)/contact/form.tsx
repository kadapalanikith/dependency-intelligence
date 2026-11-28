'use client';

import { useState } from 'react';
import { Button, Field, FormError, Input, Select, Textarea } from '@/components/ui';

export function ContactForm() {
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setState('sending');
    const f = new FormData(e.currentTarget);
    const res = await fetch('/api/v1/contact', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: f.get('name'), email: f.get('email'), topic: f.get('topic'), message: f.get('message'), company: f.get('company') || undefined }),
    }).catch(() => null);
    if (!res || !res.ok) {
      const body = await res?.json().catch(() => null);
      setError(body?.errors?.[0]?.message ?? body?.detail ?? 'Could not send your message. Please try again.');
      setState('idle');
      return;
    }
    setState('sent');
  }

  if (state === 'sent') {
    return (
      <div role="status" className="rounded-lg border border-line bg-surface p-6">
        <p className="font-semibold">Message received.</p>
        <p className="mt-1 text-[13px] text-muted">We will reply to the email address you provided.</p>
      </div>
    );
  }
  return (
    <form onSubmit={submit} className="space-y-4 rounded-lg border border-line bg-surface p-6">
      <FormError message={error} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" htmlFor="name">
          <Input id="name" name="name" required maxLength={100} autoComplete="name" />
        </Field>
        <Field label="Work email" htmlFor="email">
          <Input id="email" name="email" type="email" required maxLength={254} autoComplete="email" />
        </Field>
      </div>
      <Field label="Topic" htmlFor="topic">
        <Select id="topic" name="topic" defaultValue="SALES">
          <option value="SALES">Plans & pricing</option>
          <option value="SUPPORT">Product support</option>
          <option value="SECURITY">Security</option>
          <option value="OTHER">Something else</option>
        </Select>
      </Field>
      {/* Honeypot: hidden from people, filled by naive bots. */}
      <input type="text" name="company" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden />
      <Field label="Message" htmlFor="message">
        <Textarea id="message" name="message" required minLength={10} maxLength={5000} rows={6} />
      </Field>
      <Button type="submit" disabled={state === 'sending'}>
        {state === 'sending' ? 'Sending…' : 'Send message'}
      </Button>
    </form>
  );
}
