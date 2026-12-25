import type { Metadata } from 'next';
import { hreflangFor, SITE_URL } from '@/lib/seo';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { getLegalContent } from '@/lib/legal-content';
import { LegalDocument } from '@/components/legal/legal-document';

// ISR (cost incident, Dec 2026): served by the CDN, regenerated at most every 86400 s.
// Editorial copy: it changes with a deployment or a rare edit, so one refresh a day is plenty.
export const revalidate = 86400;

const SITE = SITE_URL;
const PATH = 'accessibilite';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const tSeo = await getTranslations({ locale, namespace: 'seo' });
  const doc = getLegalContent('accessibilite', locale);
  return {
    title: doc.title,
    // Dedicated text, at most 160 characters (QA SEO-003): the body
    // copy it used to reuse was cut by search engines.
    description: tSeo('descriptions.accessibility'),
    alternates: {
      canonical: `${SITE}/${locale}/${PATH}`,
      languages: hreflangFor(PATH),
    },
  };
}

export default async function AccessibilitePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <LegalDocument doc={getLegalContent('accessibilite', locale)} />;
}
