import type { ReactNode } from 'react';
import { redirect } from '@/i18n/navigation';
import { LEGACY_PEER_REVIEW_UI } from '@/lib/legacy-review';

// Hidden since KOHOP (D-13, QA INT-014): the old reading-committee queue
// leads to the KOHOP queue. The page and its data are kept; set
// `LEGACY_PEER_REVIEW_UI` to true to reach them again.
export default async function LegacyReviewLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  if (!LEGACY_PEER_REVIEW_UI) {
    const { locale } = await params;
    redirect({ href: '/admin/kohop', locale });
  }
  return children;
}
