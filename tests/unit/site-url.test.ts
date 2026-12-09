import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { resolveSiteUrl } from '@/lib/seo';
import robots from '@/app/robots';

// SEO-006 — robots.txt, the sitemap, canonicals and og:url fell back to
// http://localhost:3000 whenever NEXT_PUBLIC_SITE_URL was missing, with no
// guard: a production deployment without the variable would have told
// search engines that the site lives on localhost.

describe('resolveSiteUrl — adresse canonique du site', () => {
  it('prend NEXT_PUBLIC_SITE_URL quand elle est posée, sans barre finale', () => {
    expect(
      resolveSiteUrl({
        NEXT_PUBLIC_SITE_URL: 'https://beta.democracy-together.org/ ',
        VERCEL: '1',
        VERCEL_ENV: 'production',
        VERCEL_PROJECT_PRODUCTION_URL: 'autre.example.org',
      }),
    ).toBe('https://beta.democracy-together.org');
  });

  it('en production Vercel sans la variable, retombe sur le domaine de production, jamais localhost', () => {
    expect(
      resolveSiteUrl({
        VERCEL: '1',
        VERCEL_ENV: 'production',
        VERCEL_PROJECT_PRODUCTION_URL: 'beta.democracy-together.org',
        VERCEL_URL: 'democracy-together-abc123.vercel.app',
      }),
    ).toBe('https://beta.democracy-together.org');
  });

  it('en préversion Vercel, retombe sur l’adresse du déploiement', () => {
    expect(
      resolveSiteUrl({
        VERCEL: '1',
        VERCEL_ENV: 'preview',
        VERCEL_PROJECT_PRODUCTION_URL: 'beta.democracy-together.org',
        VERCEL_URL: 'democracy-together-git-x.vercel.app',
      }),
    ).toBe('https://democracy-together-git-x.vercel.app');
  });

  it('échoue bruyamment sur Vercel si aucune adresse n’est connue', () => {
    expect(() =>
      resolveSiteUrl({ VERCEL: '1', VERCEL_ENV: 'production' }),
    ).toThrow(/NEXT_PUBLIC_SITE_URL/);
  });

  it('garde localhost hors Vercel (développement, CI, recette locale)', () => {
    expect(resolveSiteUrl({})).toBe('http://localhost:3000');
    expect(resolveSiteUrl({ NODE_ENV: 'production' })).toBe(
      'http://localhost:3000',
    );
  });
});

describe('robots.txt', () => {
  it('ne pose plus la directive Host, non standard', () => {
    expect(robots()).not.toHaveProperty('host');
  });
});

describe('Une seule source pour l’adresse du site', () => {
  // 35 files each recomputed `NEXT_PUBLIC_SITE_URL || localhost`: a guard
  // added in one place would not have reached the others.
  function files(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
      const p = join(dir, name);
      return statSync(p).isDirectory()
        ? files(p)
        : /\.(ts|tsx)$/.test(name) && !/\.test\./.test(name)
          ? [p]
          : [];
    });
  }

  it('aucun fichier de src/ ne relit NEXT_PUBLIC_SITE_URL hors de src/lib/seo.ts', () => {
    const offenders = files('src').filter(
      (f) =>
        f !== join('src', 'lib', 'seo.ts') &&
        readFileSync(f, 'utf8').includes('NEXT_PUBLIC_SITE_URL'),
    );
    expect(offenders).toEqual([]);
  });
});
