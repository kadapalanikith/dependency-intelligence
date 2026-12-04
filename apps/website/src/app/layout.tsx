import type { Metadata, Viewport } from 'next';
import { Archivo, JetBrains_Mono } from 'next/font/google';
import './globals.css';

// The width axis is used for display text only (see .display in globals.css).
const sans = Archivo({ subsets: ['latin'], variable: '--font-archivo', display: 'swap', axes: ['wdth'] });
const mono = JetBrains_Mono({ subsets: ['latin'], variable: '--font-jetbrains', display: 'swap' });

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: 'Dependency Intelligence — know what your software depends on', template: '%s · Dependency Intelligence' },
  description:
    'Inventory every package, API and cloud service your applications depend on. Detect vulnerabilities, outages and deprecations, and see exactly which projects are affected.',
  applicationName: 'Dependency Intelligence',
  openGraph: { type: 'website', siteName: 'Dependency Intelligence', url: siteUrl },
  twitter: { card: 'summary_large_image' },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#06323A' },
    { media: '(prefers-color-scheme: dark)', color: '#072A31' },
  ],
};

/** Applies the saved or system theme before first paint to avoid a flash. */
const themeScript = `(function(){try{var t=localStorage.getItem('di-theme');var d=t?t==='dark':matchMedia('(prefers-color-scheme: dark)').matches;document.documentElement.classList.toggle('dark',d)}catch(e){}})()`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
