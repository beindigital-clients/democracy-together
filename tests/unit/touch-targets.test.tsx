// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { Checkbox } from '@/components/ui/checkbox';

// VIS-010 (QA 09/12): touch targets under 24 px at 390 px — footer links
// 18 px high (legal links 16 px) on every page, the 20 × 20 checkboxes
// ("Ne pas me citer" on /don, the profile), the CSV/JSON pills of the
// Baromètre (22 px), the "Toute la bibliothèque" link of the home page
// (16 px). WCAG 2.5.8 asks for 24 × 24, the campaign for 44 where it fits.
// happy-dom measures no box: the test reads the classes that set the size
// (`min-h-11` = 44 px, `min-h-6` = 24 px).

afterEach(cleanup);

const src = (...p: string[]) =>
  readFileSync(join(process.cwd(), 'src', ...p), 'utf8');

// Every opening `<Link …>` tag of a file, its attributes included.
const linkTags = (code: string) =>
  [...code.matchAll(/<Link\b[^>]*>/g)].map((m) => m[0]);

describe('Cibles tactiles (VIS-010)', () => {
  it('pied de page : chaque lien fait 44 px de haut sur mobile', () => {
    const tags = linkTags(src('components', 'layout', 'site-footer.tsx'));
    expect(tags.length).toBeGreaterThan(4);
    for (const tag of tags) expect(tag).toMatch(/\bmin-h-11\b/);
  });

  it('accueil : les liens « Toute la bibliothèque » et « événements » font 44 px', () => {
    const home = src('app', '[locale]', '(site)', 'page.tsx');
    for (const label of ['{c.analyses.cta}', '{c.events.cta}']) {
      const end = home.indexOf(label);
      const tag = home.slice(home.lastIndexOf('<Link', end), end);
      expect(tag, label).toMatch(/\bmin-h-11\b/);
    }
  });

  it('Baromètre : les pastilles de téléchargement font au moins 24 px', () => {
    const page = src('app', '[locale]', '(site)', 'barometre', 'page.tsx');
    // The small format pills (11 px text), not the full "Télécharger" button.
    const pills = [...page.matchAll(/<a\b[^>]*\bdownload\b[^>]*>/g)]
      .map((m) => m[0])
      .filter((tag) => tag.includes('text-[11px]'));
    expect(pills.length).toBeGreaterThan(0);
    for (const tag of pills) {
      expect(tag).toMatch(/\bmin-h-6\b/);
      expect(tag).toMatch(/\bmin-w-6\b/);
    }
  });

  it('case à cocher : zone de toucher de 24 px autour de la case de 20 px', () => {
    render(<Checkbox aria-label="Ne pas me citer" />);
    const box = screen.getByRole('checkbox');
    expect(box.className).toMatch(/\bsize-5\b/);
    expect(box.className).toMatch(/\brelative\b/);
    // A 2 px pseudo-element on each side: 20 + 2 × 2 = 24 px.
    expect(box.className).toMatch(/before:-inset-0\.5/);
    expect(box.className).toMatch(/before:absolute/);
  });
});
