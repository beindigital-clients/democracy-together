import type { Metadata } from 'next';
import { hreflangFor, SITE_URL } from '@/lib/seo';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { fetchPublicQuery } from '@/lib/convex-cache';
import { api } from '@convex/_generated/api';
import { Link } from '@/i18n/navigation';
import { Reveal, RevealGroup, RevealItem } from '@/components/motion/reveal';
import { resolveLocale, intlLocale } from '@/i18n/locale';
import { PUB_THEMES } from '@/lib/publications';
import { isNetworkTheme } from '@convex/lib/themes';
import { TribuneComposer } from '@/components/tribune/tribune-composer';
import { MyPosts } from '@/components/tribune/my-posts';
import { vocabulary } from '@/i18n/vocabulary';
import { contentLangAttrs } from '@/i18n/content-lang';
import { fetchOrFallback, EMPTY_TRIBUNE_POSTS } from '@/lib/convex-fallback';
import { ChoiceLink } from '@/components/ui/choice-link';
import { Badge } from '@/components/ui/badge';

const SITE = SITE_URL;

function param(value: string | string[] | undefined): string | undefined {
  const v = Array.isArray(value) ? value[0] : value;
  return v && v.trim() ? v.trim() : undefined;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'tribune' });
  return {
    title: t('metaTitle'),
    description: t('metaDescription'),
    alternates: {
      canonical: `${SITE}/${locale}/tribune`,
      languages: hreflangFor(`tribune`),
    },
  };
}

export default async function TribunePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const loc = resolveLocale(locale);
  const sp = await searchParams;
  // The URL parameter is free, the query argument is not: a value outside
  // the vocabulary is mapped to "no filter" here, rather than being sent
  // as is and failing argument validation.
  const raw = param(sp.theme);
  const theme = raw && isNetworkTheme(raw) ? raw : undefined;

  const t = await getTranslations('tribune');
  const tl = await getTranslations('library');
  // Backend unreachable -> no posts, not a 500 (F-02).
  const posts = await fetchOrFallback(
    'tribune',
    () =>
      fetchPublicQuery(api.tribune.listPosts, { theme }, { revalidate: 120 }),
    EMPTY_TRIBUNE_POSTS,
  );

  const fmtDate = (ms: number) =>
    new Intl.DateTimeFormat(intlLocale(loc), {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(ms);

  return (
    <div className="mx-auto max-w-[1100px] px-4 py-12 sm:px-6 md:py-16">
      <header className="max-w-[64ch]">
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

      {/* Code of conduct (F-50) + posting */}
      <Reveal className="mt-8 grid gap-4 lg:grid-cols-[1.4fr_1fr] lg:items-start">
        <div className="space-y-4">
          <TribuneComposer />
          {/* Status of one's own posts, visible to the author only (A-11). */}
          <MyPosts />
        </div>
        <aside className="rounded-md border border-line bg-surface p-5">
          <h2 className="font-mono text-[11px] uppercase tracking-[0.1em] text-muted">
            {t('conductTitle')}
          </h2>
          <p className="mt-2 text-[13px] leading-relaxed text-ink-soft">
            {t('conductBody')}
          </p>
        </aside>
      </Reveal>

      {/* Filter by theme */}
      <Reveal className="mt-10">
        <div
          role="group"
          aria-label={t('filterLabel')}
          className="flex flex-wrap gap-2"
        >
          <ChoiceLink href="/tribune" active={!theme}>
            {t('allThemes')}
          </ChoiceLink>
          {PUB_THEMES.map((s) => (
            <ChoiceLink
              key={s}
              href={{ pathname: '/tribune', query: { theme: s } }}
              active={theme === s}
            >
              {vocabulary(tl, 'themes.', s)}
            </ChoiceLink>
          ))}
        </div>
      </Reveal>

      {/* Feed */}
      {posts.length === 0 ? (
        <div className="mt-8 rounded-md border border-dashed border-line-strong bg-surface px-6 py-16 text-center">
          <p className="text-ink-soft">{t('empty')}</p>
        </div>
      ) : (
        <RevealGroup as="ul" className="mt-8 flex flex-col gap-4">
          {posts.map((p) => (
            <RevealItem as="li" key={p._id}>
              <Link
                href={`/tribune/${p._id}`}
                className="block rounded-md border border-line bg-surface p-5 transition-colors hover:border-ink"
              >
                <div className="flex flex-wrap items-center gap-2 text-[12px]">
                  <Badge variant="accent">
                    {vocabulary(tl, 'themes.', p.theme)}
                  </Badge>
                  <span className="font-mono uppercase tracking-[0.06em] text-muted">
                    {vocabulary(t, 'format_', p.format)}
                  </span>
                  {p.isDeepening ? (
                    <span className="font-mono uppercase tracking-[0.06em] text-muted">
                      · {t('deepeningBadge')}
                    </span>
                  ) : null}
                </div>
                {/* Writing language of the post (RGAA 8.7): see the detail page. */}
                <h2
                  {...contentLangAttrs(p.lang, loc)}
                  className="mt-2 font-display text-xl leading-snug"
                >
                  {p.title}
                </h2>
                <p
                  {...contentLangAttrs(p.lang, loc)}
                  className="mt-1.5 line-clamp-2 text-[15px] leading-relaxed text-ink-soft"
                >
                  {p.excerpt}
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-muted">
                  <span>{p.authorName}</span>
                  <span aria-hidden="true">·</span>
                  <span>{fmtDate(p.createdAt)}</span>
                  <span aria-hidden="true">·</span>
                  <span>{t('commentsCount', { count: p.commentCount })}</span>
                </div>
              </Link>
            </RevealItem>
          ))}
        </RevealGroup>
      )}
    </div>
  );
}
