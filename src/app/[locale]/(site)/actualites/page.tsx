import type { Metadata } from 'next';
import { hreflangFor, SITE_URL } from '@/lib/seo';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { resolveLocale } from '@/i18n/locale';
import { loadNews } from '@/lib/contenus/load';
import { PostCard } from '@/components/news/post-card';
import { Reveal, RevealGroup, RevealItem } from '@/components/motion/reveal';

// ISR (cost incident, Dec 2026): served by the CDN, regenerated at most every 300 s.
// News published by staff during the day: five minutes.
export const revalidate = 300;

const SITE = SITE_URL;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'news' });
  return {
    title: t('metaTitle'),
    description: t('subtitle'),
    alternates: {
      canonical: `${SITE}/${locale}/actualites`,
      languages: hreflangFor(`actualites`),
    },
  };
}

export default async function NewsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('news');
  // The articles of the back office (`contentNews`), or the coded ones while
  // the table holds no published article or Convex does not answer: the list
  // is never left empty by an outage (`src/lib/contenus/load.ts`).
  const { items: posts } = await loadNews(resolveLocale(locale));

  return (
    <div className="mx-auto max-w-[1100px] px-4 py-12 sm:px-6 md:py-16">
      <header className="max-w-[60ch]">
        <Reveal>
          <p className="font-mono text-xs uppercase tracking-[0.14em] text-muted">
            {t('eyebrow')}
          </p>
          <h1 className="mt-3 font-display text-[clamp(30px,4vw,46px)] font-medium leading-[1.08] tracking-[-0.02em]">
            {t('title')}
          </h1>
          <p className="mt-4 text-lg leading-relaxed text-ink-soft">
            {t('subtitle')}
          </p>
        </Reveal>
      </header>

      {posts.length === 0 ? (
        <Reveal className="mt-10 rounded-md border border-dashed border-line-strong bg-surface px-6 py-16 text-center text-ink-soft">
          {t('empty')}
        </Reveal>
      ) : (
        <RevealGroup
          as="ul"
          aria-label={t('title')}
          className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
        >
          {posts.map((p) => (
            <RevealItem as="li" key={p.slug}>
              <PostCard post={p} locale={locale} headingLevel={2} />
            </RevealItem>
          ))}
        </RevealGroup>
      )}
    </div>
  );
}
