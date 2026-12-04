import type { Metadata } from 'next';
import { ForgotPassword } from '../email-link';

export const metadata: Metadata = { title: 'Reset your password', robots: { index: false }, referrer: 'no-referrer' };

export default function Page() {
  return <ForgotPassword />;
}
