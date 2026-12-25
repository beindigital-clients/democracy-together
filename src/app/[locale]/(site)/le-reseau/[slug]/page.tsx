import type { Metadata } from 'next';
import { hreflangFor, SITE_URL } from '@/lib/seo';
import { cache } from 'react';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { fetchPublicQuery } from '@/lib/convex-cache';
import { api } from '@convex/_generated/api';
import { Link } from '@/i18n/navigation';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { countryName, countryFlag, languageName } from '@/lib/orgs';
import { vocabulary } from '@/i18n/vocabulary';
import { contentLangAttrs, ORG_DESCRIPTION_LOCALE } from '@/i18n/content-lang';
import { fetchOrFallback } from '@/lib/convex-fallback';
import { DataUnavailable } from '@/components/ui/data-unavailable';
import { safeHref } from '@/lib/safe-href';
import { ArrowBack } from '@/components/ui/arrow';
import { OrgFollowButton } from '@/components/social/org-follow-button';

// ISR (cost incident, Dec 2026): served by the CDN, regenerated at most every 600 s.
// Organization profile edited by its admins: ten minutes.
export const revalidate = 600;

// No slug is prerendered at build time (the list lives in Convex and changes
// during the day): an empty list is what makes this dynamic route ISR-capable.
// The first request for a slug renders and caches the page, the CDN serves it
// until `revalidate` elapses, and an unknown slug still ends in `notFound()`.
export function generateStaticParams() {
  return [];
}

const SITE = SITE_URL;

// Read once per request: `generateMetadata` and the page ask for the same
// entry. `undefined` = the request failed; `null` = no entry (F-02).
const loadOrg = cache(async (slug: string) =>
  fetchOrFallback(
    'le-reseau/[slug]',
    () =>
      fetchPublicQuery(
        api.organizations.getBySlug,
        { slug },
        { revalidate: 600 },
      ),
    undefined,
  ),
);

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}): Promise<Metadata> {
  const { locale, slug } = await params;
  // See bibliotheque/[slug]: a throw in `generateMetadata` takes down the page
  // before it even renders (F-02).
  const org = await loadOrg(slug);
  if (!org) return {};
  return {
    title: org.name,
    description: org.description,
    alternates: {
      canonical: `${SITE}/${locale}/le-reseau/${slug}`,
      languages: hreflangFor(`le-reseau/${slug}`),
    },
  };
}

export default async function OrgProfilePage({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  // Confusing a failed request (`undefined`) with no entry (`null`) would turn
  // an outage into a 404 (F-02).
  const org = await loadOrg(slug);
  if (org === undefined) {
    return (
      <div className="mx-auto max-w-[1100px] px-4 py-16 sm:px-6">
        <DataUnavailable />
      </div>
    );
  }
  // `getBySlug` returns ONLY active entries (and no longer serves `status`):
  // a pending/suspended entry is indistinguishable here from a missing one.
  if (!org) notFound();

  const [t, td, to, tl] = await Promise.all([
    getTranslations('directory.profile'),
    getTranslations('directory'),
    getTranslations('orgAdmin'),
    getTranslations('library'),
  ]);
  const websiteHref = safeHref(org.websiteUrl);
  // Entry supplement (F-21, accounts workstream): logo, publications by its
  // accounts, members if the organization chose so. A failure of this
  // second read must not take down the entry: it returns `null`, and the
  // page makes do with what it has.
  const details = await fetchOrFallback(
    'le-reseau/[slug]:details',
    () =>
      fetchPublicQuery(
        api.orgAdmin.publicDetails,
        { slug },
        { revalidate: 600 },
      ),
    null,
  );

  // KOHOP contributions published by this organization's members. Optional:
  // a failed read leaves the entry as it was.
  const kohop = await fetchOrFallback(
    'le-reseau/[slug]:kohop',
    () =>
      fetchPublicQuery(
        api.kohopPublic.byOrganization,
        { organizationSlug: slug },
        { revalidate: 600 },
      ),
    [],
  );
  const tkp = await getTranslations('kohopPublic');

  return (
    <div className="mx-auto max-w-[1100px] px-4 py-10 sm:px-6 md:py-14">
      <Link
        href="/le-reseau"
        className="inline-flex items-center gap-1.5 font-mono text-xs uppercase tracking-[0.12em] text-muted transition-colors hover:text-ink"
      >
        <ArrowBack /> {t('back')}
      </Link>

      <header className="mt-6 border-b border-line pb-8">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-xs uppercase tracking-[0.1em] text-muted">
          <span aria-hidden="true">{countryFlag(org.country)}</span>
          <span>{countryName(org.country, locale)}</span>
          <span className="text-line-strong">·</span>
          <span>{vocabulary(td, 'regions.', org.region)}</span>
        </div>
        <div className="mt-3 flex items-center gap-4">
          {details?.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- signed Convex storage URL, outside Next's image loader
            <img
              src={details.logoUrl}
              alt={to('logoAlt', { org: org.name })}
              width={64}
              height={64}
              className="h-16 w-16 shrink-0 rounded-sm border border-line bg-paper object-contain"
            />
          ) : null}
          <h1 className="min-w-0 wrap-anywhere font-display text-[clamp(30px,4.5vw,48px)] font-medium leading-[1.05] tracking-[-0.02em]">
            {org.name}
          </h1>
        </div>
        <div className="mt-5 flex flex-wrap gap-1.5">
          {org.themes.map((theme) => (
            <Badge key={theme} variant="accent">
              {vocabulary(td, 'themes.', theme)}
            </Badge>
          ))}
        </div>
      </header>

      <div className="mt-8 grid gap-10 lg:grid-cols-[1fr_300px]">
        <div>
          <h2 className="font-display text-2xl">{t('about')}</h2>
          <p
            {...(org.description
              ? contentLangAttrs(ORG_DESCRIPTION_LOCALE, locale)
              : {})}
            className="mt-3 max-w-[68ch] leading-relaxed text-ink-soft"
          >
            {org.description ?? '—'}
          </p>

          <h2 className="mt-10 font-display text-2xl">{t('publications')}</h2>
          {details && details.publications.length > 0 ? (
            <ul className="mt-3 divide-y divide-line rounded-md border border-line bg-surface">
              {details.publications.map((p) => (
                <li key={p.slug}>
                  <Link
                    href={`/bibliotheque/${p.slug}`}
                    className="flex min-h-11 flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-5 py-3 hover:bg-accent-tint/60"
                  >
                    <span className="wrap-anywhere font-medium text-ink">
                      {p.title}
                    </span>
                    <span className="font-mono text-xs text-muted">
                      {vocabulary(tl, 'types.', p.type)} · {p.year}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <div className="mt-3 rounded-md border border-dashed border-line-strong bg-surface px-5 py-8 text-sm text-ink-soft">
              {to('publicPublicationsEmpty')}
            </div>
          )}

          {kohop.length > 0 ? (
            <>
              <h2 className="mt-10 font-display text-2xl">
                {tkp('orgSection')}
              </h2>
              <ul className="mt-3 divide-y divide-line rounded-md border border-line bg-surface">
                {kohop.map((c) => (
                  <li key={c.slug}>
                    <Link
                      href={`/kohop/${c.slug}`}
                      lang={c.lang}
                      className="flex min-h-11 flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-5 py-3 hover:bg-accent-tint/60"
                    >
                      <span className="wrap-anywhere font-medium text-ink">
                        {c.title}
                      </span>
                      <span className="font-mono text-xs text-muted">
                        KOHOP · {new Date(c.publishedAt).getUTCFullYear()}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          ) : null}

          {details?.members && details.members.length > 0 ? (
            <>
              <h2 className="mt-10 font-display text-2xl">
                {to('publicMembersTitle')}
              </h2>
              <ul className="mt-3 flex flex-wrap gap-2">
                {details.members.map((m, i) => (
                  <Badge
                    asChild
                    key={`${m.name}-${i}`}
                    size="lg"
                    className="wrap-anywhere"
                  >
                    <li>{m.name}</li>
                  </Badge>
                ))}
              </ul>
            </>
          ) : null}
        </div>

        <aside className="space-y-6">
          {/* Following the organization ("social" workstream): client island,
              absent for an anonymous or non-member visitor. */}
          <OrgFollowButton orgId={org._id} />
          <div className="rounded-md border border-line bg-surface p-5">
            <dl className="space-y-4 text-sm">
              <div>
                <dt className="font-mono text-[11px] uppercase tracking-[0.1em] text-muted">
                  {t('region')}
                </dt>
                <dd className="mt-1">
                  {vocabulary(td, 'regions.', org.region)}
                </dd>
              </div>
              <div>
                <dt className="font-mono text-[11px] uppercase tracking-[0.1em] text-muted">
                  {t('country')}
                </dt>
                <dd className="mt-1">
                  <span aria-hidden="true">{countryFlag(org.country)}</span>{' '}
                  {countryName(org.country, locale)}
                </dd>
              </div>
              <div>
                <dt className="font-mono text-[11px] uppercase tracking-[0.1em] text-muted">
                  {t('languages')}
                </dt>
                <dd className="mt-1">
                  {org.languages.map((l) => languageName(l, locale)).join(', ')}
                </dd>
              </div>
              {/* ADDRESS SUPPLIED BY THE ENTRY, hence by a third party (pentest
                  M-9): filled in at membership, reviewed by a moderator who
                  judges an organization, not a character string. The
                  scheme is now refused on write
                  (convex/lib/onboarding.ts); this filter covers entries
                  ALREADY stored, which no validation has ever seen. A
                  refused scheme removes the whole block: there is nothing to
                  offer the visitor, and certainly not an inert link. */}
              {websiteHref ? (
                <div>
                  <dt className="font-mono text-[11px] uppercase tracking-[0.1em] text-muted">
                    {t('website')}
                  </dt>
                  <dd className="mt-1">
                    <a
                      href={websiteHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="break-words text-accent-text hover:underline"
                    >
                      {t('visitWebsite')} ↗
                    </a>
                  </dd>
                </div>
              ) : null}
            </dl>
          </div>

          <div className="rounded-md border border-accent-edge bg-accent-tint p-5">
            <p className="text-sm text-accent-text">{t('joinCta')}</p>
            <Button asChild className="mt-3 w-full">
              <Link href="/adhesion">{t('joinLink')}</Link>
            </Button>
          </div>
        </aside>
      </div>
    </div>
  );
}
