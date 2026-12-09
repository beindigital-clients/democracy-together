import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SEARCH_SOURCES } from '@convex/lib/searchSources';
import { routing } from '@/i18n/routing';
import { hitMeta } from '@/lib/search';

// SITE SEARCH — EVENTS (QA INT-002). Rendering side: an event result says
// WHEN it takes place, and its section has a label in every catalogue.

const ctx = (locale: string) => ({
  library: ((k: string) => k) as never,
  search: ((k: string) => k) as never,
  locale,
});

describe('Recherche — résultats « événement »', () => {
  it('la source « events » est dans le registre', () => {
    expect(SEARCH_SOURCES).toContain('events');
  });

  it("affiche la date de l'événement dans la langue de la page", () => {
    const hit = {
      source: 'events',
      title: 'Webinaire',
      path: '/evenements/w',
      kind: 'webinaire',
      date: '2026-12-20',
    };
    expect(hitMeta(hit, ctx('fr'))).toBe('20 décembre 2026');
    expect(hitMeta(hit, ctx('en'))).toBe('December 20, 2026');
  });

  it('chaque section du registre a son libellé dans les cinq langues', () => {
    for (const locale of routing.locales) {
      const messages = JSON.parse(
        readFileSync(
          join(process.cwd(), 'src', 'messages', `${locale}.json`),
          'utf8',
        ),
      ) as { search: Record<string, string> };
      for (const source of SEARCH_SOURCES) {
        expect(
          messages.search[`section_${source}`],
          `${locale}: search.section_${source}`,
        ).toBeTruthy();
      }
    }
  });
});
