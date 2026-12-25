import { fetchPublicQuery } from '@/lib/convex-cache';
import { api } from '@convex/_generated/api';
import { routing } from '@/i18n/routing';
import { loadNews } from '@/lib/contenus/load';
import { EMPTY_PUBLICATION_LIST, fetchOrFallback } from '@/lib/convex-fallback';
import { buildLlmsTxt, type LlmsEntry, type LlmsLink } from '@/lib/llms-txt';
import { isPreLaunch } from '@/lib/pre-launch';
import { SITE_NAME, SITE_URL } from '@/lib/seo';

// /llms.txt: the site's map for AI assistants (see `src/lib/llms-txt.ts`).
// Rebuilt at most once an hour, so a new publication shows up without a
// deploy and an assistant's fetch never waits on the database.
export const revalidate = 3600;

const LINK_LOCALE = 'en';
const MAX_ENTRIES = 25;

// Static pages worth an assistant's attention. Every path is in the sitemap
// (`STATIC_PATHS`); private and sign-in areas are not here.
const PAGES: LlmsLink[] = [
  {
    path: '',
    title: 'Home',
    summary: 'what the network does and its latest work',
  },
  {
    path: 'a-propos',
    title: 'About',
    summary: 'mission, governance and the people behind the network',
  },
  {
    path: 'le-reseau',
    title: 'The network',
    summary: 'member think tanks and organisations',
  },
  {
    path: 'bibliotheque',
    title: 'Library',
    summary: 'reports, policy briefs, working papers and datasets',
  },
  // `barometre` is deliberately NOT listed: its scores are placeholders (see
  // `barometer-content.ts`). Add it back when the data is real.
  {
    path: 'thematiques',
    title: 'Themes',
    summary: 'the topics the network works on',
  },
  { path: 'experts', title: 'Experts', summary: 'researchers of the network' },
  { path: 'rapports', title: 'Annual reports', summary: 'one report per year' },
  {
    path: 'evenements',
    title: 'Events',
    summary: 'summit, webinars and regional workshops',
  },
  { path: 'actualites', title: 'News', summary: 'announcements and updates' },
  {
    path: 'appels-a-projets',
    title: 'Calls for projects',
    summary: 'open calls for network members',
  },
  {
    path: 'adhesion',
    title: 'Join the network',
    summary: 'how a think tank or researcher applies',
  },
  { path: 'presse', title: 'Press', summary: 'press room' },
  { path: 'contact', title: 'Contact', summary: 'write to the team' },
];

export async function GET() {
  // Demo deployment: nothing here is meant for assistants yet.
  if (isPreLaunch()) {
    return new Response(
      `# ${SITE_NAME}\n\n> This site is a pre-launch demo and is not public yet. Please do not index or cite it.\n`,
      { headers: { 'Content-Type': 'text/plain; charset=utf-8' } },
    );
  }

  // `fetchOrFallback` rethrows Next's static-rendering signals (a bare catch
  // would freeze the fallback into the cached file) and logs a real outage.
  // On a failure the file still serves the static pages.
  const { items: publicationItems } = await fetchOrFallback(
    'llms.txt/publications',
    () =>
      fetchPublicQuery(api.publications.listPublished, {}, { revalidate: 600 }),
    EMPTY_PUBLICATION_LIST,
  );
  const publications: LlmsEntry[] = publicationItems
    .slice(0, MAX_ENTRIES)
    .map((p) => ({ slug: p.slug, title: p.title, summary: p.type }));

  // `loadNews` already goes through `fetchOrFallback` and falls back to the
  // news shipped in the code, so it needs no wrapper here.
  const { items: newsItems } = await loadNews(LINK_LOCALE);
  const news: LlmsEntry[] = newsItems
    .slice(0, MAX_ENTRIES)
    .map((n) => ({ slug: n.slug, title: n.title, summary: n.excerpt }));

  const body = buildLlmsTxt({
    siteName: SITE_NAME,
    siteUrl: SITE_URL,
    linkLocale: LINK_LOCALE,
    locales: routing.locales,
    description:
      'International network of think tanks for democracy · Africa–Europe and beyond.',
    pages: PAGES,
    publications,
    news,
  });

  return new Response(body, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}
