import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { routing } from '@/i18n/routing';
import { clampDescription, META_DESCRIPTION_MAX } from '@/lib/seo';
import { routeFile } from './_app-path';

// SEO-003 — eleven pages served a meta description of 172 to 252
// characters: search engines cut it at about 160. The pages reused body copy
// (a hero standfirst, a legal intro); they now read a dedicated, shorter
// text from the `seo.descriptions` namespace.

type Messages = Record<string, unknown>;

function messages(locale: string): Messages {
  return JSON.parse(
    readFileSync(`src/messages/${locale}.json`, 'utf8'),
  ) as Messages;
}

// Every string stored under a key named `metaDescription`, wherever it is.
function metaDescriptions(node: unknown, path = ''): [string, string][] {
  if (!node || typeof node !== 'object') return [];
  return Object.entries(node as Messages).flatMap(([k, v]) => {
    const p = path ? `${path}.${k}` : k;
    if (typeof v === 'string')
      return k === 'metaDescription' && !v.includes('{') ? [[p, v]] : [];
    return metaDescriptions(v, p);
  });
}

const PAGES = [
  'about',
  'barometer',
  'events',
  'membership',
  'cercle',
  'privacy',
  'accessibility',
  'legal',
];

describe('Meta descriptions : 160 caractères au plus (SEO-003)', () => {
  for (const locale of routing.locales) {
    it(`${locale} : chaque page listée a sa description dédiée, courte`, () => {
      const seo = messages(locale).seo as {
        descriptions: Record<string, string>;
      };
      for (const page of PAGES) {
        const text = seo.descriptions[page];
        expect(text, `${locale} seo.descriptions.${page}`).toBeTruthy();
        expect(
          text.length,
          `${locale} seo.descriptions.${page}`,
        ).toBeLessThanOrEqual(META_DESCRIPTION_MAX);
      }
    });

    it(`${locale} : aucune clé metaDescription ne dépasse 160 caractères`, () => {
      for (const [key, text] of metaDescriptions(messages(locale)))
        expect(text.length, `${locale} ${key}`).toBeLessThanOrEqual(
          META_DESCRIPTION_MAX,
        );
    });
  }

  it('les pages lisent leur description dédiée, pas le texte du corps', () => {
    const pages: Record<string, string> = {
      'a-propos': 'about',
      barometre: 'barometer',
      evenements: 'events',
      adhesion: 'membership',
      cercle: 'cercle',
      confidentialite: 'privacy',
      accessibilite: 'accessibility',
      'mentions-legales': 'legal',
    };
    for (const [dir, key] of Object.entries(pages)) {
      const src = readFileSync(routeFile(dir, 'page.tsx'), 'utf8');
      expect(src, dir).toMatch(
        new RegExp(`description: tSeo\\('descriptions\\.${key}'\\)`),
      );
    }
  });
});

describe('clampDescription — texte venu des données', () => {
  it('laisse intact un texte court', () => {
    expect(clampDescription('Un résumé court.')).toBe('Un résumé court.');
  });

  it('coupe un texte long sur un mot, avec une ellipse, sous 160 caractères', () => {
    const long = 'Une analyse comparée des régulations. '.repeat(10);
    const out = clampDescription(long);
    expect(out.length).toBeLessThanOrEqual(160);
    expect(out.endsWith('…')).toBe(true);
    expect(long.startsWith(out.slice(0, -1))).toBe(true);
    expect(out.slice(0, -1)).not.toMatch(/\s$/);
  });
});
