'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Menu, X } from 'lucide-react';
import { useState } from 'react';
import { Logo } from '@/components/logo';
import { buttonClass, cn, ThemeToggle } from '@/components/ui';

const links = [
  { href: '/features', label: 'Features' },
  { href: '/pricing', label: 'Pricing' },
  { href: '/security', label: 'Security' },
  { href: '/about', label: 'About' },
  { href: '/contact', label: 'Contact' },
];

export function MarketingNav() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  return (
    <header className="stage sticky top-0 z-30">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
        <Link href="/" aria-label="Dependency Intelligence home">
          <Logo />
        </Link>
        <nav aria-label="Main" className="hidden items-center gap-7 text-sm lg:flex">
          {links.map((l) => (
            <Link key={l.href} href={l.href} aria-current={path === l.href ? 'page' : undefined} className={cn('text-muted underline-offset-8 transition-colors hover:text-fg', path === l.href && 'text-fg underline decoration-accent decoration-2')}>
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="hidden items-center gap-2 lg:flex">
          <ThemeToggle />
          <Link href="/login" className={buttonClass({ variant: 'ghost' })}>
            Sign in
          </Link>
          <Link href="/register" className={buttonClass({ variant: 'primary' })}>
            Start free
          </Link>
        </div>
        <button className="-mr-2.5 p-2.5 lg:hidden" aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>
      {open ? (
        <nav aria-label="Mobile" className="border-t border-line px-6 py-3 lg:hidden">
          {links.map((l) => (
            <Link key={l.href} href={l.href} className="block py-2.5 text-base" onClick={() => setOpen(false)}>
              {l.label}
            </Link>
          ))}
          <div className="mt-2 flex gap-2">
            <Link href="/login" className={buttonClass({ variant: 'secondary' })}>Sign in</Link>
            <Link href="/register" className={buttonClass()}>Start free</Link>
          </div>
        </nav>
      ) : null}
    </header>
  );
}
