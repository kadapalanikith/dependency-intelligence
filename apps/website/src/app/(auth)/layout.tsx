import Link from 'next/link';
import { Logo } from '@/components/logo';
import { Providers } from '@/components/providers';

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <Providers>
      <div className="relative flex min-h-screen flex-col items-center justify-center px-4 py-12">
        <div className="ledger-grid absolute inset-0" aria-hidden />
        <Link href="/" className="relative mb-8" aria-label="Home">
          <Logo />
        </Link>
        <main className="relative w-full max-w-sm">{children}</main>
      </div>
    </Providers>
  );
}
