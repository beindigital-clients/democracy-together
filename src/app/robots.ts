import type { MetadataRoute } from 'next';
import { routing } from '@/i18n/routing';
import { ALLOWED_AI_CRAWLERS, BLOCKED_AI_CRAWLERS } from '@/lib/ai-crawlers';
import { isPreLaunch } from '@/lib/pre-launch';
import { SITE_URL } from '@/lib/seo';

// robots.txt (F-07): indexing of public pages, exclusion of private zones
// (back office, member area, auth funnels) and the API. Points to the
// sitemap.
const SITE = SITE_URL;

// Truly PRIVATE segments, one per locale (localePrefix 'always').
//
// "Private" and "not indexable" are no longer conflated (client decision of
// 23/09). The three authentication funnels — connexion, connexion-otp,
// mot-de-passe-oublie — carried BOTH protections, which cancelled each other
// out: a crawler that honours the `Disallow` never comes to read the
// `noindex` set in the page, so the second safeguard only served to document
// an intention. The `Disallow` is removed, the `noindex` stays: the crawler
// comes by, reads the directive and applies it. It is the more reliable of
// the two configurations, and `tests/unit/seo-coherence.test.ts` now forbids
// recombining them.
//
// `inscription` stays here: the page only redirects to /adhesion, it
// carries no metadata and has no business in an index.
//
// `cloud` (the guests-only cloud space) is deliberately NOT here: its page
// declares `noindex`, and a `Disallow` would stop a crawler from ever reading
// it. The page holds no data anyway; everything is behind the guest's code.
const PRIVATE = ['admin', 'espace-membre', 'espaces', 'inscription'];

const QUERY_STRINGS = '/*?*';

export default function robots(): MetadataRoute.Robots {
  // Demo deployment: nothing is for crawlers, AI ones included, and no sitemap
  // is advertised. The `X-Robots-Tag: noindex` header stays as a second layer.
  if (isPreLaunch()) {
    return { rules: [{ userAgent: '*', disallow: '/' }] };
  }
  const disallow = [
    '/api/',
    // Any address with a query string: facet filters, sort orders, pagination
    // and search terms (`/fr/bibliotheque?themes=…`, `/fr/recherche?q=…`).
    // Those pages are rendered per request and their addresses are
    // combinatorial, so a crawler that follows every facet link multiplies
    // function runs and origin transfer (cost incident, Dec 2026) for pages
    // that canonicalize to the clean list. The clean list URLs stay open. `*`
    // and `?` are supported by Google, Bing and the AI crawlers this site
    // names; a crawler that ignores wildcards is not made worse off.
    QUERY_STRINGS,
    ...routing.locales.flatMap((l) => PRIVATE.map((p) => `/${l}/${p}`)),
  ];
  return {
    rules: [
      { userAgent: '*', allow: '/', disallow },
      // AI crawlers get their own group, with the SAME private zones. A
      // crawler follows the most specific group that names it and ignores `*`
      // entirely: a bare `Allow: /` here would open the back office to it.
      ...(ALLOWED_AI_CRAWLERS.length
        ? [{ userAgent: [...ALLOWED_AI_CRAWLERS], allow: '/', disallow }]
        : []),
      ...(BLOCKED_AI_CRAWLERS.length
        ? [{ userAgent: [...BLOCKED_AI_CRAWLERS], disallow: '/' }]
        : []),
    ],
    // No `host`: `Host:` is a Yandex-only directive that other crawlers
    // ignore or flag (QA SEO-006). The canonical origin is already in the
    // sitemap URL and in every page's canonical.
    sitemap: `${SITE}/sitemap.xml`,
  };
}
