import Link from 'next/link';
import { Logo } from '@/components/logo';
import { buttonClass } from '@/components/styles';

export default function NotFound() {
  return (
    <main className="stage flex min-h-screen flex-col justify-between px-6 py-6 lg:p-12">
      <Link href="/" className="self-start" aria-label="Home"><Logo /></Link>
      <div>
        <svg viewBox="0 0 600 60" className="mb-8 w-full max-w-2xl" fill="none" aria-hidden>
          <path d="M0 30H260" className="stroke-accent" strokeWidth="10" />
          <path d="M340 30H600" className="stroke-line-strong" strokeWidth="3" strokeDasharray="4 10" />
          <rect x="250" y="14" width="32" height="32" className="fill-accent" />
        </svg>
        <h1 className="display text-4xl">This page does not exist.</h1>
        <p className="mt-3 text-muted">The route ends here. The link may be old, or the record was deleted.</p>
        <Link href="/" className={buttonClass({ size: 'lg', className: 'mt-6' })}>Go home</Link>
      </div>
      <span />
    </main>
  );
}
