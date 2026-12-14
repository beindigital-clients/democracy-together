import { describe, it, expect } from 'vitest';
import robots from '@/app/robots';
import { routing } from '@/i18n/routing';
import {
  ALLOWED_AI_CRAWLERS,
  BLOCKED_AI_CRAWLERS,
  allowedAiCrawlers,
} from '@/lib/ai-crawlers';
import { buildLlmsTxt, type LlmsTxtInput } from '@/lib/llms-txt';
import { SITE_URL, websiteJsonLd } from '@/lib/seo';

// Optimisation for AI assistants: robots.txt names their crawlers, /llms.txt
// maps the site for them, and the WebSite entry says the five languages are
// one site.

function rulesOf(userAgent: string) {
  const all = robots().rules;
  const rules = Array.isArray(all) ? all : [all];
  return rules.find((r) =>
    Array.isArray(r.userAgent)
      ? r.userAgent.includes(userAgent)
      : r.userAgent === userAgent,
  );
}

describe('robots.txt names the AI crawlers', () => {
  it('has a group for the retrieval and the training crawlers', () => {
    for (const name of [
      'OAI-SearchBot',
      'ChatGPT-User',
      'GPTBot',
      'ClaudeBot',
    ]) {
      expect(rulesOf(name), name).toBeDefined();
    }
  });

  it('keeps the private zones closed to them, as for every other crawler', () => {
    // A crawler follows the most specific group that names it and ignores `*`:
    // an AI group with a bare `Allow: /` would open the back office.
    const generic = rulesOf('*');
    expect(generic?.disallow).toBeTruthy();
    for (const name of ALLOWED_AI_CRAWLERS) {
      expect(rulesOf(name)?.disallow, name).toEqual(generic?.disallow);
    }
    const ai = rulesOf('GPTBot');
    expect(ai?.disallow).toContain('/fr/admin');
    expect(ai?.disallow).toContain('/en/espace-membre');
    expect(ai?.disallow).toContain('/api/');
  });

  it('refuses nobody by default and never lists a name twice', () => {
    expect(BLOCKED_AI_CRAWLERS).toEqual([]);
    expect(new Set(ALLOWED_AI_CRAWLERS).size).toBe(ALLOWED_AI_CRAWLERS.length);
  });

  it('drops a blocked crawler from the allowed list', () => {
    const allowed = allowedAiCrawlers(['GPTBot', 'CCBot']);
    expect(allowed).not.toContain('GPTBot');
    expect(allowed).not.toContain('CCBot');
    expect(allowed).toContain('OAI-SearchBot');
    expect(allowed).toHaveLength(ALLOWED_AI_CRAWLERS.length - 2);
  });
});

const INPUT: LlmsTxtInput = {
  siteName: 'Democracy Together',
  siteUrl: 'https://example.org',
  linkLocale: 'en',
  locales: ['fr', 'en'],
  description: 'A network.',
  pages: [
    { path: '', title: 'Home', summary: 'start here' },
    { path: 'a-propos', title: 'About', summary: 'who we are' },
  ],
  publications: [
    { slug: 'rapport-1', title: 'Report [draft]', summary: 'rapport' },
  ],
  news: [{ slug: 'news-1', title: 'First\nnews', summary: 'An excerpt.' }],
};

describe('/llms.txt', () => {
  const out = buildLlmsTxt(INPUT);

  it('follows the llms.txt layout: H1, quote, then H2 sections of links', () => {
    const lines = out.split('\n');
    expect(lines[0]).toBe('# Democracy Together');
    expect(lines[2]).toBe('> A network.');
    expect(out).toContain('\n## Main pages\n');
    expect(out).toContain('\n## Publications\n');
    expect(out).toContain('\n## News\n');
    expect(out).toContain('\n## Optional\n');
  });

  it('links every page under the chosen language prefix', () => {
    expect(out).toContain('- [Home](https://example.org/en): start here');
    expect(out).toContain(
      '- [About](https://example.org/en/a-propos): who we are',
    );
    expect(out).toContain('https://example.org/en/bibliotheque/rapport-1');
    expect(out).toContain('https://example.org/en/actualites/news-1');
  });

  it('cannot be broken by a title typed in the back office', () => {
    expect(out).toContain('- [Report draft](');
    expect(out).toContain('- [First news](');
    expect(out).not.toMatch(/\[[^\]\n]*\n/);
  });

  it('falls back to the slug when a title has no text left', () => {
    const odd = buildLlmsTxt({
      ...INPUT,
      publications: [{ slug: 'only-brackets', title: '[]', summary: '' }],
    });
    expect(odd).toContain(
      '- [only-brackets](https://example.org/en/bibliotheque/only-brackets)',
    );
  });

  it('encodes a slug and shortens a long note', () => {
    const odd = buildLlmsTxt({
      ...INPUT,
      news: [{ slug: 'a b/c', title: 'T', summary: 'x'.repeat(500) }],
    });
    expect(odd).toContain('/en/actualites/a%20b%2Fc)');
    const line = odd.split('\n').find((l) => l.includes('a%20b%2Fc')) ?? '';
    expect(line.length).toBeLessThan(300);
    expect(line.endsWith('…')).toBe(true);
  });

  it('drops an empty section instead of printing an empty heading', () => {
    const bare = buildLlmsTxt({ ...INPUT, publications: [], news: [] });
    expect(bare).not.toContain('## Publications');
    expect(bare).not.toContain('## News');
    expect(bare).toContain('## Main pages');
  });
});

describe('WebSite structured data', () => {
  const site = websiteJsonLd('A network.', 'fr');

  it('declares every language the routing serves', () => {
    expect(site['@type']).toBe('WebSite');
    expect(site.inLanguage).toEqual([...routing.locales]);
  });

  it('points its search action at the real search page', () => {
    expect(site.potentialAction.target.urlTemplate).toBe(
      `${SITE_URL}/fr/recherche?q={search_term_string}`,
    );
  });

  it('gives each language its own identity', () => {
    expect(websiteJsonLd('A network.', 'en')['@id']).not.toBe(site['@id']);
    expect(site['@id']).toBe(`${SITE_URL}/fr#website`);
  });

  it('references the organization instead of copying it', () => {
    expect(site.publisher).toEqual({ '@id': `${SITE_URL}/#organization` });
  });
});
