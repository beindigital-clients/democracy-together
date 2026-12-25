import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { THEMES, color, contrast, layered, textToken } from './_tokens';

// A11Y-001 (QA 09/12): on /fr/admin, the label of a card whose queue waits
// ("Messages non traités") was `text-muted` on `bg-accent-tint`: #646771 on
// #e3e4e2, 4.42:1 for 11 px text (axe color-contrast, serious). The ratio is
// computed here from the class the page sets and from `globals.css`, on the
// tint laid over both page backgrounds, in both themes.

const page = readFileSync(
  join(process.cwd(), 'src/app/[locale]/(app)/admin/page.tsx'),
  'utf8',
);

describe('Tableau de bord admin — libellé des cartes (A11Y-001)', () => {
  it('le libellé tient 4,5:1 sur la carte en attente, en clair et en sombre', () => {
    const label = /<p className="([^"]+)">\s*\{t\(c\.key\)\}/.exec(page);
    expect(label).not.toBeNull();
    const token = textToken(label![1]);
    expect(token).not.toBeNull();
    for (const name of ['light', 'dark']) {
      const theme = THEMES[name];
      for (const bg of ['paper', 'surface']) {
        const card = layered(theme, 'accent-tint', bg);
        expect(
          contrast(color(theme, token!), card),
          `${token} / ${name} / tint over --${bg}`,
        ).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});
