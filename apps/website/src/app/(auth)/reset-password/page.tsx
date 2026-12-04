import type { Metadata } from 'next';
import { ResetPassword } from '../email-link';

export const metadata: Metadata = { title: 'Choose a new password', robots: { index: false }, referrer: 'no-referrer' };

export default function Page() {
  return <ResetPassword />;
}
