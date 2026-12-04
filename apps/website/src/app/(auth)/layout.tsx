import Link from 'next/link';
import { Logo } from '@/components/logo';
import { Providers } from '@/components/providers';

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <Providers>
      <div className="grid min-h-screen grid-rows-[auto_1fr] lg:grid-cols-[1.1fr_1fr] lg:grid-rows-1">
        <aside className="stage relative flex flex-col justify-between overflow-hidden px-6 py-5 lg:p-12">
          <Link href="/" className="relative self-start" aria-label="Home">
            <Logo />
          </Link>
          <Routes />
          <p className="display relative hidden max-w-md text-3xl lg:block">Are we affected, and where?</p>
        </aside>
        <main className="flex items-start px-6 py-10 lg:items-center lg:px-16">
          <div className="w-full max-w-sm">{children}</div>
        </main>
      </div>
    </Providers>
  );
}

/** Decorative load path filling the stage: one signal, many dependents. */
function Routes() {
  const ends = [75, 150, 225, 345, 410, 470];
  const live = new Set([1, 4]);
  const order = [0, 2, 3, 5, 1, 4]; // live routes last, on top
  return (
    <svg viewBox="0 0 640 570" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 hidden h-full w-full lg:block" aria-hidden fill="none">
      {order.map((i) => {
        const y = ends[i]!;
        const up = y < 285;
        return <path key={y} d={`M-10 285H220a16 16 0 0 ${up ? '0 16-16' : '1 16 16'}V${up ? y + 16 : y - 16}a16 16 0 0 ${up ? '1 16-16' : '0 16 16'}H660`} className={live.has(i) ? 'stroke-accent' : 'stroke-line-strong'} strokeWidth={live.has(i) ? 5 : 2} />;
      })}
      <path d="M-10 285H220" className="stroke-accent" strokeWidth="16" />
      <rect x="160" y="253" width="64" height="64" className="fill-accent" />
      {ends.map((y, i) => <rect key={y} x="452" y={y - 13} width="26" height="26" className={live.has(i) ? 'fill-accent' : 'fill-bg stroke-line-strong'} strokeWidth="2" />)}
    </svg>
  );
}
