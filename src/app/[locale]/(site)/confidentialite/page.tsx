import type { Metadata } from 'next';
import { hreflangFor, SITE_URL } from '@/lib/seo';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { getLegalContent } from '@/lib/legal-content';
import {
  LegalDocument,
  type LegalSectionWithSlot,
} from '@/components/legal/legal-document';
import { AudienceOptOut } from '@/components/analytics/audience-opt-out';

// ISR (cost incident, Dec 2026): served by the CDN, regenerated at most every 86400 s.
// Editorial copy: it changes with a deployment or a rare edit, so one refresh a day is plenty.
export const revalidate = 86400;

const SITE = SITE_URL;
const PATH = 'confidentialite';

// The "Cookies et traceurs" sections sit at the same position in all five
// languages (src/lib/legal-content.ts): the two processing operations of the
// outreach workstream — audience measurement and the newsletter's double
// opt-in — are described RIGHT AFTER, where a reader looking for "traceurs"
// will find them.
const AFTER_COOKIES = 7;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const tSeo = await getTranslations({ locale, namespace: 'seo' });
  const doc = getLegalContent('confidentialite', locale);
  return {
    title: doc.title,
    // Dedicated text, at most 160 characters (QA SEO-003): the body
    // copy it used to reuse was cut by search engines.
    description: tSeo('descriptions.privacy'),
    alternates: {
      canonical: `${SITE}/${locale}/${PATH}`,
      languages: hreflangFor(PATH),
    },
  };
}

export default async function ConfidentialitePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const doc = getLegalContent('confidentialite', locale);
  const t = await getTranslations('privacy');

  const added: LegalSectionWithSlot[] = [
    {
      heading: t('audienceHeading'),
      body: [
        t('audienceP1'),
        t('audienceP2'),
        t('audienceP3'),
        t('audienceP4'),
      ],
      after: <AudienceOptOut />,
    },
    {
      heading: t('newsletterHeading'),
      body: [t('newsletterP1'), t('newsletterP2'), t('newsletterP3')],
    },
  ];
  const sections: LegalSectionWithSlot[] = [...doc.sections];
  sections.splice(Math.min(AFTER_COOKIES, sections.length), 0, ...added);

  return <LegalDocument doc={{ ...doc, sections }} />;
}
