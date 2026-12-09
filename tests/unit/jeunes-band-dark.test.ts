import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { THEMES, color, contrast, luminance, over } from './_tokens';

// VIS-014 (QA 09/12): the "Hub jeunes" band of /fr and the saffron blocks of
// /fr/jeunes kept the bright #f58b1a fill in the dark theme — a ~900 px
// orange slab on a dark page. These full-bleed blocks now paint with the
// `accent-band` tokens: the saffron itself in light, a dimmed saffron in
// dark, with their own text and button colours. Ratios computed from
// `globals.css`; the pages are read for the classes they set.

const page = (...p: string[]) =>
  readFileSync(join(process.cwd(), 'src/app/[locale]', ...p), 'utf8')
    .split('\n')
    .filter((l) => !l.trimStart().startsWith('//'))
    .join('\n');

describe('Bandeau Hub jeunes en thème sombre (VIS-014)', () => {
  it('en sombre, le bandeau est une teinte atténuée, plus l’aplat saffron', () => {
    const dark = THEMES['jeunes dark'];
    const band = color(dark, 'accent-band');
    expect(band).not.toEqual(color(dark, 'accent'));
    // A dark surface: far below the saffron's luminance (~0.38).
    expect(luminance(band)).toBeLessThan(0.06);
  });

  it('en clair, le bandeau reste le saffron de la marque', () => {
    const light = THEMES['jeunes light'];
    expect(color(light, 'accent-band')).toEqual(color(light, 'accent'));
  });

  for (const name of ['jeunes light', 'jeunes dark']) {
    it(`${name} : textes du bandeau ≥ 4,5:1, y compris à 80 %`, () => {
      const t = THEMES[name];
      const band = color(t, 'accent-band');
      const ink = color(t, 'accent-band-ink');
      for (const p of [1, 0.9, 0.85, 0.8]) {
        expect(
          contrast(over(ink, p, band), band),
          `ink ${p * 100}%`,
        ).toBeGreaterThanOrEqual(4.5);
      }
      const action = color(t, 'accent-band-action');
      expect(
        contrast(color(t, 'accent-band-action-ink'), action),
        'button label',
      ).toBeGreaterThanOrEqual(4.5);
      // The button stands out from the band (non-text contrast, 1.4.11).
      expect(contrast(action, band), 'button edge').toBeGreaterThanOrEqual(3);
    });
  }

  it('la section Hub jeunes de l’accueil utilise les jetons du bandeau', () => {
    const home = page('page.tsx');
    const start = home.indexOf('data-universe="jeunes"');
    const section = home.slice(start, home.indexOf('</section>', start));
    expect(section).toContain('bg-accent-band');
    expect(section).not.toMatch(/\bbg-accent\b(?!-)/);
    expect(section).not.toMatch(/accent-contrast/);
  });

  it('les aplats saffron de /jeunes utilisent les jetons du bandeau', () => {
    const jeunes = page('jeunes', 'page.tsx');
    // Large blocks (sections and cards), not the small dots and chips.
    const blocks = [
      ...jeunes.matchAll(/<(?:section|RevealItem)\b[^>]*className="([^"]*)"/g),
    ]
      .map((m) => m[1])
      .filter((c) => /\bbg-accent\b(?!-)/.test(c));
    expect(blocks).toEqual([]);
    expect(jeunes).toContain('bg-accent-band');
  });
});
