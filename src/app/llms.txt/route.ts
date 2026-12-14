import { fetchQuery } from 'convex/nextjs';
import { api } from '@convex/_generated/api';
import { routing } from '@/i18n/routing';
import { loadNews } from '@/lib/contenus/load';
import { buildLlmsTxt, type LlmsEntry, type LlmsLink } from '@/lib/llms-txt';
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
  {
    path: 'barometre',
    title: 'Barometer',
    summary: 'Africa–Europe freedom index, with its published methodology',
  },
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
  let publications: LlmsEntry[] = [];
  try {
    const { items } = await fetchQuery(api.publications.listPublished, {});
    publications = items.slice(0, MAX_ENTRIES).map((p) => ({
      slug: p.slug,
      title: p.title,
      summary: p.type,
    }));
  } catch {
    /* Convex unreachable: the file still serves the static pages. */
  }

  let news: LlmsEntry[] = [];
  try {
    const { items } = await loadNews(LINK_LOCALE);
    news = items.slice(0, MAX_ENTRIES).map((n) => ({
      slug: n.slug,
      title: n.title,
      summary: n.excerpt,
    }));
  } catch {
    /* same */
  }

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
