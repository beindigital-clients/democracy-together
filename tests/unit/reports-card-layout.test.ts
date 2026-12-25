import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// VIS-016 (QA 09/12): on /fr/rapports at 390 px, the "Rapport d'activité
// 2026" card put its text and the "Lire le rapport →" link side by side:
// the text held in ~150 px over nine lines. Below `sm` the card now stacks
// (text on the full width, link under it). happy-dom measures no layout:
// the test reads the card's classes.

const page = readFileSync(
  join(process.cwd(), 'src/app/[locale]/(site)/rapports/page.tsx'),
  'utf8',
);

describe('Rapports — carte sur mobile (VIS-016)', () => {
  it('la carte empile texte et lien sous `sm`, côte à côte au-delà', () => {
    const card = /className="(group [^"]*)"/.exec(page)?.[1] ?? '';
    expect(card).toMatch(/\bflex-col\b/);
    expect(card).toMatch(/\bsm:flex-row\b/);
    expect(card).toMatch(/\bsm:items-center\b/);
  });
});
