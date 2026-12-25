import type { ReactNode } from 'react';
import { redirect } from '@/i18n/navigation';
import { LEGACY_PEER_REVIEW_UI } from '@/lib/legacy-review';

// Hidden since KOHOP (D-13, QA INT-014): the old reviewer screen leads to
// the KOHOP reviewer's side. The page and its data are kept; set
// `LEGACY_PEER_REVIEW_UI` to true to reach them again.
export default async function LegacyMyReviewsLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  if (!LEGACY_PEER_REVIEW_UI) {
    const { locale } = await params;
    redirect({ href: '/espace-membre/relectures', locale });
  }
  return children;
}
