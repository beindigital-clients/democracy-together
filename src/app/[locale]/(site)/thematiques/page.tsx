import type { Metadata } from 'next';
import { hreflangFor, SITE_URL } from '@/lib/seo';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { fetchPublicQuery } from '@/lib/convex-cache';
import { api } from '@convex/_generated/api';
import { Link } from '@/i18n/navigation';
import { Reveal, RevealGroup, RevealItem } from '@/components/motion/reveal';
import { resolveLocale } from '@/i18n/locale';
import { loadThemes } from '@/lib/contenus/load';
import { vocabulary } from '@/i18n/vocabulary';
import { fetchOrFallback, EMPTY_PUBLICATION_LIST } from '@/lib/convex-fallback';
import { ArrowForward } from '@/components/ui/arrow';

// ISR (cost incident, Dec 2026): served by the CDN, regenerated at most every 600 s.
// Theme counts follow the library, which members feed: ten minutes.
export const revalidate = 600;

const SITE = SITE_URL;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'thematiques' });
  return {
    title: t('metaTitle'),
    description: t('metaDescription'),
    alternates: {
      canonical: `${SITE}/${locale}/thematiques`,
      languages: hreflangFor(`thematiques`),
    },
  };
}

export default async function ThematiquesPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const loc = resolveLocale(locale);
  const t = await getTranslations('thematiques');
  const tl = await getTranslations('library'); // themes.* labels
  // Overviews: the `contentThemes` table (order and texts edited in the
  // back office), or the hard-coded fallback text. Backend unreachable -> the
  // hard-coded overviews are still served, with a zero count: losing them for
  // a count would be a high price to pay for secondary data (F-02).
  const { items: syntheses } = await loadThemes(loc);
  const { facets } = await fetchOrFallback(
    'thematiques',
    () =>
      fetchPublicQuery(
        api.publications.listPublished,
        { sort: 'recent' },
        { revalidate: 600 },
      ),
    EMPTY_PUBLICATION_LIST,
  );
  const counts = new Map(facets.themes.map((f) => [f.value, f.count]));

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-12 sm:px-6 md:py-16">
      <header className="max-w-[62ch]">
        <Reveal>
          <p className="font-mono text-xs uppercase tracking-[0.14em] text-muted">
            {t('eyebrow')}
          </p>
          <h1 className="mt-3 font-display text-[clamp(30px,4vw,46px)] font-medium leading-[1.08] tracking-[-0.02em]">
            {t('title')}
          </h1>
          <p className="mt-4 text-lg leading-relaxed text-ink-soft">
            {t('lead')}
          </p>
        </Reveal>
      </header>

      <RevealGroup as="ul" className="mt-10 grid gap-5 md:grid-cols-2">
        {syntheses.map((s, i) => (
          <RevealItem as="li" key={s.slug}>
            <Link
              href={`/thematiques/${s.slug}`}
              className="group flex h-full flex-col rounded-sm border border-line bg-surface p-6 transition-colors hover:border-ink"
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs text-accent-text">
                  {String(i + 1).padStart(2, '0')}
                  {s.dimension ? ` · ${s.dimension}` : ''}
                </span>
                <span className="font-mono text-[11px] uppercase tracking-[0.06em] text-muted">
                  {t('count', { count: counts.get(s.slug) ?? 0 })}
                </span>
              </div>
              <h2 className="mt-3 font-display text-2xl leading-tight">
                {s.title ?? vocabulary(tl, 'themes.', s.slug)}
              </h2>
              <p className="mt-2 flex-1 text-[15px] leading-relaxed text-ink-soft">
                {s.lead}
              </p>
              <span className="mt-4 text-sm font-semibold text-accent-text group-hover:underline">
                {t('explore')} <ArrowForward />
              </span>
            </Link>
          </RevealItem>
        ))}
      </RevealGroup>
    </div>
  );
}
