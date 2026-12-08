import type { Metadata } from 'next';
import { setRequestLocale } from 'next-intl/server';
import { CloudApp } from '@/components/cloud/cloud-app';

// The cloud space is private and reachable by one shareable link. Search
// engines have nothing to index here, and nothing to follow.
export const metadata: Metadata = {
  title: 'Espace cloud',
  robots: { index: false, follow: false },
};

// PUBLIC shell of the cloud space: it holds no data. Everything a guest sees
// is read, after sign-in, through functions that check the session token on
// every call (convex/cloud*.ts). A guest has no site account: no Convex Auth,
// no member area.
export default async function CloudPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-10 sm:px-6 sm:py-14">
      <CloudApp />
    </div>
  );
}
