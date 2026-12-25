import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// INT-004 (QA 09/12): on /jeunes, the closing block "Prêt à rejoindre le
// hub ?" offered "Créer mon profil" but sent people to /adhesion — the
// membership application of the network, not the youth hub. The youth
// application lives on the same page (`#rejoindre`): the anonymous form for a
// visitor, and for a signed-in account the hint that leads to its youth space
// (/espace-membre/jeunes). Same contract as the page's other "join" buttons.

const PAGE = join(
  process.cwd(),
  'src',
  'app',
  '[locale]',
  '(site)',
  'jeunes',
  'page.tsx',
);

// Comment lines stripped: a guard must read the code, not the prose.
const code = readFileSync(PAGE, 'utf8')
  .split('\n')
  .filter((ligne) => !ligne.trimStart().startsWith('//'))
  .join('\n');

// The opening tag of the link (or anchor) whose label is `labelExpr`.
function lienAvecLibelle(labelExpr: string): string | undefined {
  const fin = code.indexOf(labelExpr);
  if (fin < 0) return undefined;
  const debut = Math.max(
    code.lastIndexOf('<Link', fin),
    code.lastIndexOf('<a', fin),
  );
  return code.slice(debut, fin);
}

describe('Hub Jeunes — « Créer mon profil » mène au parcours Jeunes', () => {
  it('le bouton du bloc final pointe vers la candidature Jeunes de la page', () => {
    const lien = lienAvecLibelle('{c.cta.primary}');
    expect(lien).toBeDefined();
    expect(lien).toMatch(/href="#rejoindre"/);
    expect(lien).not.toMatch(/\/adhesion/);
  });

  it('la section cible existe bien sur la page', () => {
    expect(code).toMatch(/<section\b[^>]*\bid="rejoindre"/);
  });
});
