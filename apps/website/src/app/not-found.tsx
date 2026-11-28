import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-6 text-center">
      <p className="font-mono text-xs uppercase tracking-[0.18em] text-accent">404</p>
      <h1 className="mt-2 text-2xl font-semibold">This page does not exist.</h1>
      <Link href="/" className="mt-4 text-[13px] text-accent hover:underline">Go home</Link>
    </main>
  );
}
