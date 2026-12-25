import { describe, it, expect, vi, afterEach } from 'vitest';
import robots from '@/app/robots';

// BOTS MUST NOT CRAWL FILTER URLS (cost incident, Dec 2026).
//
// Faceted pages (`/fr/bibliotheque?themes=…&sort=…`, `/fr/le-reseau?region=…`,
// `/fr/tribune?theme=…`, `/fr/recherche?q=…`) are rendered per request and have
// a combinatorial number of addresses: a crawler that follows every facet link
// multiplies function runs and origin transfer for pages that all canonicalize
// to the clean list. The clean list URL (no query string) stays crawlable.

afterEach(() => {
  vi.unstubAllEnvs();
});

type Rule = {
  userAgent?: string | string[];
  allow?: string | string[];
  disallow?: string | string[];
};
const asList = (v: string | string[] | undefined) =>
  v === undefined ? [] : Array.isArray(v) ? v : [v];

function rulesFor(agent: string): Rule | undefined {
  const rules = robots().rules as Rule[];
  return rules.find((r) => asList(r.userAgent).includes(agent));
}

describe('robots.txt — adresses à paramètres', () => {
  it('interdit toute adresse avec query string au robot générique', () => {
    const star = rulesFor('*')!;
    expect(asList(star.disallow)).toContain('/*?*');
  });

  it('interdit aussi les adresses à paramètres aux robots IA autorisés', () => {
    const rules = robots().rules as Rule[];
    const ai = rules.filter(
      (r) => r.allow === '/' && !asList(r.userAgent).includes('*'),
    );
    for (const rule of ai) {
      expect(asList(rule.disallow)).toContain('/*?*');
    }
  });

  it('laisse crawlables les listes sans paramètre et garde les zones privées fermées', () => {
    const disallow = asList(rulesFor('*')!.disallow);
    expect(disallow).not.toContain('/fr/bibliotheque');
    expect(disallow).not.toContain('/fr/le-reseau');
    expect(disallow).toContain('/fr/admin');
    expect(disallow).toContain('/api/');
  });
});
