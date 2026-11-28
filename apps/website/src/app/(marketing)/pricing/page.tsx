import type { Metadata } from 'next';
import Link from 'next/link';
import { Check } from 'lucide-react';
import { buttonClass, cn } from '@/components/styles';
import { Hero } from '../prose';

export const metadata: Metadata = { title: 'Pricing', description: 'Plans for teams of every size.', alternates: { canonical: '/pricing' } };

const plans = [
  {
    name: 'Free',
    price: '$0',
    note: 'Available today',
    cta: { href: '/register', label: 'Create workspace' },
    features: ['Up to 5 members', 'Unlimited projects', 'GitHub repository scanning', 'OSV vulnerability matching', 'HTTP monitoring (5-minute minimum interval)', 'Email, push and in-app alerts'],
  },
  {
    name: 'Team',
    price: 'Contact us',
    note: 'Paid plans are not yet generally available',
    cta: { href: '/contact', label: 'Talk to us' },
    highlight: true,
    features: ['Everything in Free', 'More members', '1-minute monitoring intervals', 'GitHub Advisory API enrichment', 'Longer observation retention'],
  },
  {
    name: 'Enterprise',
    price: 'Contact us',
    note: 'Custom terms',
    cta: { href: '/contact', label: 'Contact sales' },
    features: ['Everything in Team', 'SSO (planned)', 'Audit log export', 'Dedicated support'],
  },
];

export default function Pricing() {
  return (
    <>
      <Hero eyebrow="Pricing" title="Start free. Scale when your dependency graph does." />
      <section className="mx-auto grid max-w-6xl gap-4 px-6 py-14 md:grid-cols-3">
        {plans.map((p) => (
          <div key={p.name} className={cn('flex flex-col rounded-lg border bg-surface p-6', p.highlight ? 'border-accent' : 'border-line')}>
            <h2 className="font-semibold">{p.name}</h2>
            <p className="mt-3 text-2xl font-semibold tracking-tight">{p.price}</p>
            <p className="mt-1 text-xs text-subtle">{p.note}</p>
            <ul className="mt-6 flex-1 space-y-2 text-[13px]">
              {p.features.map((f) => (
                <li key={f} className="flex gap-2">
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ok" aria-hidden />
                  {f}
                </li>
              ))}
            </ul>
            <Link href={p.cta.href} className={cn(buttonClass({ variant: p.highlight ? 'primary' : 'secondary' }), 'mt-6')}>
              {p.cta.label}
            </Link>
          </div>
        ))}
      </section>
    </>
  );
}
