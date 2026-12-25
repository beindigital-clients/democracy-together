import { describe, it, expect } from 'vitest';
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import {
  KNOWN_LOCALE_SEGMENTS,
  NOT_FOUND_SEGMENT,
  notFoundRewriteFor,
  ROUTE_PATTERNS,
} from '@/lib/not-found-routes';

// The list of first segments known to the middleware (R-04) must reflect
// the ACTUAL folders of `src/app/[locale]/`: a folder added without its entry
// would respond 404 in production.
const LOCALE_DIR = join(process.cwd(), 'src', 'app', '[locale]');

// `(site)` and `(app)` are ROUTE GROUPS: folders that organize the tree (one
// provider each, see tests/unit/public-pages-static.test.ts) but add no URL
// segment. They are transparent here: the segments are the ones inside them.
const isGroup = (entry: string) => /^\(.+\)$/.test(entry);
function segmentDirs(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (!statSync(full).isDirectory()) continue;
    if (isGroup(entry)) out.push(...segmentDirs(full));
    else out.push(entry);
  }
  return out;
}
const realSegments = [...new Set(segmentDirs(LOCALE_DIR))]
  .filter((entry) => entry !== NOT_FOUND_SEGMENT)
  .sort();

describe('404 par réécriture — segments connus (R-04)', () => {
  it('la liste écrite dans le middleware est exactement celle des dossiers de [locale]', () => {
    expect([...KNOWN_LOCALE_SEGMENTS].sort()).toEqual(realSegments);
  });

  it('la page « introuvable » existe et n’est PAS un segment connu', () => {
    expect(segmentDirs(LOCALE_DIR)).toContain(NOT_FOUND_SEGMENT);
    expect(KNOWN_LOCALE_SEGMENTS).not.toContain(NOT_FOUND_SEGMENT);
  });
});

describe('404 par réécriture — notFoundRewriteFor (R-04)', () => {
  it('réécrit un premier segment inconnu sous chaque langue servie', () => {
    expect(notFoundRewriteFor('/fr/nimporte-quoi')).toBe('/fr/introuvable');
    expect(notFoundRewriteFor('/ar/xyz')).toBe('/ar/introuvable');
    expect(notFoundRewriteFor('/en/library')).toBe('/en/introuvable');
    expect(notFoundRewriteFor('/pt/xyz/abc')).toBe('/pt/introuvable');
    // Direct visit to the "not found" page: 404 too.
    expect(notFoundRewriteFor('/es/introuvable')).toBe('/es/introuvable');
  });

  it('laisse passer les routes connues, l’accueil et les chemins hors langue', () => {
    expect(notFoundRewriteFor('/fr')).toBeNull();
    expect(notFoundRewriteFor('/fr/')).toBeNull();
    expect(notFoundRewriteFor('/fr/bibliotheque')).toBeNull();
    expect(notFoundRewriteFor('/ar/le-reseau/institut-sahel')).toBeNull();
    expect(notFoundRewriteFor('/fr/admin/contact')).toBeNull();
    // Without a language prefix: next-intl redirects first.
    expect(notFoundRewriteFor('/xx')).toBeNull();
    expect(notFoundRewriteFor('/de')).toBeNull();
    expect(notFoundRewriteFor('/')).toBeNull();
    expect(notFoundRewriteFor('/api/auth')).toBeNull();
    expect(notFoundRewriteFor('/sitemap.xml')).toBeNull();
    expect(notFoundRewriteFor('/icon.png')).toBeNull();
    expect(notFoundRewriteFor('/_next/static/x.js')).toBeNull();
  });

  it('un segment vide ou nul sous une route connue est un 404 (vitrine O4)', () => {
    expect(notFoundRewriteFor('/fr/le-reseau/%00')).toBe('/fr/introuvable');
    expect(notFoundRewriteFor('/fr/bibliotheque/%00')).toBe('/fr/introuvable');
    expect(notFoundRewriteFor('/fr/le-reseau/%20')).toBe('/fr/introuvable');
    expect(notFoundRewriteFor('/fr/le-reseau//x')).toBe('/fr/introuvable');
    expect(notFoundRewriteFor('/fr/le-reseau/%E0%A4%A')).toBe(
      '/fr/introuvable',
    );
    // An ordinary slug, even encoded, is still a detail page.
    expect(notFoundRewriteFor('/fr/le-reseau/%00a')).toBe('/fr/introuvable');
    expect(notFoundRewriteFor('/fr/le-reseau/caf%C3%A9')).toBeNull();
  });
});

// VIS-008 (QA 09/12): a deep unknown address under a KNOWN first segment
// (`/fr/membres/a/b`, `/fr/actualites/a/b/c`) matched no route and fell on
// the ROOT 404 — bare, bilingual, off-brand. The middleware now also checks
// the whole path against the routes of `src/app/[locale]/`, written in
// `ROUTE_PATTERNS` and compared here with the actual page and route files.
function routeFiles(dir: string, prefix = ''): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      out.push(
        ...routeFiles(
          full,
          isGroup(entry) ? prefix : prefix ? `${prefix}/${entry}` : entry,
        ),
      );
    } else if ((entry === 'page.tsx' || entry === 'route.ts') && prefix) {
      out.push(prefix);
    }
  }
  return out;
}

describe('404 par réécriture — adresses profondes inconnues (VIS-008)', () => {
  it('la liste des routes est exactement celle des pages de [locale]', () => {
    const real = [...new Set(routeFiles(LOCALE_DIR))]
      .filter((p) => p !== NOT_FOUND_SEGMENT)
      .sort();
    expect([...ROUTE_PATTERNS].sort()).toEqual(real);
  });

  it('réécrit une adresse plus profonde que toute route connue', () => {
    expect(notFoundRewriteFor('/fr/membres/a/b')).toBe('/fr/introuvable');
    expect(notFoundRewriteFor('/fr/actualites/a/b/c')).toBe('/fr/introuvable');
    expect(notFoundRewriteFor('/ar/bibliotheque/x/inconnu')).toBe(
      '/ar/introuvable',
    );
    expect(notFoundRewriteFor('/fr/a-propos/x')).toBe('/fr/introuvable');
  });

  it('laisse passer les routes dynamiques et imbriquées existantes', () => {
    expect(notFoundRewriteFor('/fr/membres/awa-diop')).toBeNull();
    expect(notFoundRewriteFor('/fr/actualites/un-article')).toBeNull();
    expect(notFoundRewriteFor('/fr/bibliotheque/un-doc/document')).toBeNull();
    expect(
      notFoundRewriteFor('/fr/espace-membre/parcours/attestation/abc123'),
    ).toBeNull();
    expect(notFoundRewriteFor('/fr/admin/contenus/medias')).toBeNull();
    expect(notFoundRewriteFor('/fr/bibliotheque/')).toBeNull();
  });
});
