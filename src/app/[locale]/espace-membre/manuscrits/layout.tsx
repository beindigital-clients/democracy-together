import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { getTranslations } from 'next-intl/server';
import { redirect } from '@/i18n/navigation';
import { LEGACY_PEER_REVIEW_UI } from '@/lib/legacy-review';

// Page title of this member screen (RGAA 8.6): its own name, completed by the
// member-area template (`espace-membre/layout.tsx`). The page is a client
// component and cannot declare it itself.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'peerReview' });
  return { title: t('authorTitle') };
}

// Hidden since KOHOP (D-13, QA INT-014): the address leads to the author's
// KOHOP space instead of the old reading-committee screen.
export default async function ManuscriptsLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  if (!LEGACY_PEER_REVIEW_UI) {
    const { locale } = await params;
    redirect({ href: '/espace-membre/kohop', locale });
  }
  return children;
}
