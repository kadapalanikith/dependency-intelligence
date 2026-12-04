import type { Metadata } from 'next';
import { Hero } from '../prose';
import { ContactForm } from './form';

export const metadata: Metadata = { title: 'Contact', description: 'Talk to the Dependency Intelligence team.', alternates: { canonical: '/contact' } };

export default function Contact() {
  return (
    <>
      <Hero title="Talk to us.">
        Questions about plans, security reviews, or a feature you need? Send a message and we will reply by email.
      </Hero>
      <section className="mx-auto max-w-6xl px-6 py-16 [&>*]:max-w-2xl">
        <ContactForm />
      </section>
    </>
  );
}
