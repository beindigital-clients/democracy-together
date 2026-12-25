import type { MetadataRoute } from 'next';
import { fetchPublicQuery } from '@/lib/convex-cache';
import { api } from '@convex/_generated/api';
import { routing } from '@/i18n/routing';
import { loadAgenda, loadNews, loadThemes } from '@/lib/contenus/load';
import { publicReportYears, REPORT_YEARS } from '@/lib/reports-content';
import { isPreLaunch } from '@/lib/pre-launch';
import { SITE_URL } from '@/lib/seo';

// Bilingual sitemap (F-07). Each logical page is listed once per locale
// (localePrefix 'always' -> /fr and /en), with hreflang alternates
// (fr/en/x-default) consistent with the canonicals set by the
// generateMetadata functions. The dynamic fetches (publications, members,
// news) are fault-tolerant: on failure, the sitemap shrinks to the static
// pages rather than returning an error.
const SITE = SITE_URL;

// Regenerated hourly: without it the sitemap is built once and a publication
// published after the deploy never shows up in it.
export const revalidate = 3600;

type ChangeFreq = MetadataRoute.Sitemap[number]['changeFrequency'];

function localized(
  path: string,
  lastModified?: Date,
  changeFrequency: ChangeFreq = 'weekly',
): MetadataRoute.Sitemap {
  const suffix = path ? `/${path}` : '';
  const languages: Record<string, string> = {
    'x-default': `${SITE}/${routing.defaultLocale}${suffix}`,
  };
  for (const l of routing.locales) languages[l] = `${SITE}/${l}${suffix}`;
  return routing.locales.map((l) => ({
    url: `${SITE}/${l}${suffix}`,
    lastModified,
    changeFrequency,
    alternates: { languages },
  }));
}

// Static public pages (private/auth zones are excluded here AND
// disallowed in robots.txt).
const STATIC_PATHS = [
  '',
  'a-propos',
  'le-reseau',
  'bibliotheque',
  // `barometre` is deliberately NOT listed: its scores are placeholders (see
  // `barometer-content.ts`). Add it back when the data is real.
  'thematiques',
  'experts',
  'rapports',
  'tribune',
  'evenements',
  'evenements/calendrier',
  'replays',
  'jeunes',
  'adhesion',
  'appels-a-projets',
  'boite-a-outils',
  'parcours',
  'actualites',
  'contact',
  'partenaires',
  'presse',
  'don',
  'newsletter',
  // Public presentation and request form of the Cercle des Amis. Its private
  // space (/espace-membre/cercle) is never listed.
  'cercle',
  'mentions-legales',
  'confidentialite',
  'accessibilite',
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Demo deployment: advertise nothing (see `isPreLaunch`).
  if (isPreLaunch()) return [];

  const entries: MetadataRoute.Sitemap = [];

  for (const p of STATIC_PATHS) {
    entries.push(...localized(p, undefined, p === '' ? 'daily' : 'weekly'));
  }

  // Events (neutral slugs, shared across languages) — `contentEvents`
  // table, or hard-coded fallback catalogue: never a draft.
  const { items: events } = await loadAgenda(routing.defaultLocale);
  for (const e of events) entries.push(...localized(`evenements/${e.slug}`));

  // Thematic overviews (F-36) — stable slugs, same source rule.
  const { items: themes } = await loadThemes(routing.defaultLocale);
  for (const th of themes) {
    entries.push(...localized(`thematiques/${th.slug}`));
  }

  // Annual reports (F-41) — one URL per published year, shared across
  // languages: administered editions (Convex) and hard-coded editions the
  // database does not know. Database unreachable: the hard-coded years.
  let reportYears: number[] = [...REPORT_YEARS];
  try {
    reportYears = publicReportYears(
      await fetchPublicQuery(
        api.annualReports.listPublic,
        { locale: 'fr' },
        { revalidate: 3600 },
      ),
    );
  } catch {
    /* Convex unreachable: we keep the hard-coded years. */
  }
  for (const year of reportYears) {
    entries.push(...localized(`rapports/${year}`, undefined, 'yearly'));
  }

  // Published publications (Convex).
  try {
    const { items } = await fetchPublicQuery(
      api.publications.listPublished,
      {},
      { revalidate: 600 },
    );
    for (const pub of items) {
      entries.push(
        ...localized(
          `bibliotheque/${pub.slug}`,
          pub.publishedAt ? new Date(pub.publishedAt) : undefined,
        ),
      );
    }
  } catch {
    /* Convex unreachable: we keep the static pages. */
  }

  // KOHOP: the public space is listed ONLY once its access is open; during the
  // pilot its pages are readable but carry `noindex`, and an indexable list of
  // them would contradict that.
  try {
    if (
      await fetchPublicQuery(api.kohopPublic.indexable, {}, { revalidate: 600 })
    ) {
      entries.push(...localized('kohop'));
      for (const c of await fetchPublicQuery(
        api.kohopPublic.list,
        {},
        { revalidate: 600 },
      )) {
        entries.push(
          ...localized(`kohop/${c.slug}`, new Date(c.publishedAt), 'monthly'),
        );
      }
    }
  } catch {
    /* same */
  }

  // Published calls for projects and learning paths (F-60, F-57).
  try {
    const calls = await fetchPublicQuery(
      api.projectCalls.listPublicCalls,
      {},
      { revalidate: 3600 },
    );
    for (const c of calls)
      entries.push(...localized(`appels-a-projets/${c.slug}`));
    const paths = await fetchPublicQuery(
      api.toolbox.listPaths,
      {},
      { revalidate: 3600 },
    );
    for (const p of paths) entries.push(...localized(`parcours/${p.slug}`));
  } catch {
    /* same */
  }

  // Active member entries (Convex).
  try {
    const { items } = await fetchPublicQuery(
      api.organizations.listDirectory,
      {},
      { revalidate: 600 },
    );
    for (const org of items)
      entries.push(...localized(`le-reseau/${org.slug}`));
  } catch {
    /* same */
  }

  // PUBLIC profiles of people ("social" workstream). The query only returns
  // profiles whose visibility is "public": a members-only or private
  // profile has no business in an index.
  try {
    const people = await fetchPublicQuery(
      api.social.profiles.listPublicHandles,
      {},
      { revalidate: 3600 },
    );
    for (const p of people) {
      entries.push(
        ...localized(`membres/${p.handle}`, new Date(p.updatedAt), 'monthly'),
      );
    }
  } catch {
    /* same */
  }

  // News: one article, one slug, served in every language (with fallback).
  const { items: news } = await loadNews(routing.defaultLocale);
  for (const n of news) {
    entries.push(
      ...localized(
        `actualites/${n.slug}`,
        new Date(`${n.publishedOn}T00:00:00Z`),
        'monthly',
      ),
    );
  }

  return entries;
}
