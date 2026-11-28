import Link from 'next/link';
import { Logo } from '@/components/logo';
import { MarketingNav } from './nav';

export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded focus:bg-surface focus:px-3 focus:py-2">
        Skip to content
      </a>
      <MarketingNav />
      <main id="main" className="flex-1">
        {children}
      </main>
      <footer className="border-t border-line bg-surface">
        <div className="mx-auto grid max-w-6xl gap-8 px-6 py-10 text-[13px] sm:grid-cols-4">
          <div className="sm:col-span-2">
            <Logo />
            <p className="mt-3 max-w-xs text-muted">Know everything your applications depend on, detect when something becomes risky, and understand exactly which projects are affected.</p>
          </div>
          <nav aria-label="Product" className="space-y-2">
            <p className="font-semibold">Product</p>
            <Link className="block text-muted hover:text-fg" href="/features">Features</Link>
            <Link className="block text-muted hover:text-fg" href="/pricing">Pricing</Link>
            <Link className="block text-muted hover:text-fg" href="/security">Security</Link>
          </nav>
          <nav aria-label="Company" className="space-y-2">
            <p className="font-semibold">Company</p>
            <Link className="block text-muted hover:text-fg" href="/about">About</Link>
            <Link className="block text-muted hover:text-fg" href="/contact">Contact</Link>
            <Link className="block text-muted hover:text-fg" href="/login">Sign in</Link>
          </nav>
        </div>
        <div className="border-t border-line py-4 text-center text-xs text-subtle">© {new Date().getFullYear()} Dependency Intelligence</div>
      </footer>
    </div>
  );
}
