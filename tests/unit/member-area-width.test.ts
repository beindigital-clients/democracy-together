import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// VIS-013 (QA 09/12): at 1440 px, some member-area screens held their
// content to ~580-770 px (Sécurité, Mes parcours, KOHOP, Mentorat…) while
// others used the whole column (Mon réseau, Espaces); the back office held
// its tables in ~820 px (the shell capped at 1100 px), titles on three lines
// and actions on three rows. Every list screen now uses the shell's column;
// both shells take the same `--max` width token; a destructive action no
// longer looks like "Modifier". happy-dom measures no layout: the test reads
// the classes.

const read = (...p: string[]) =>
  readFileSync(join(process.cwd(), 'src', ...p), 'utf8');

const LIST_SCREENS = [
  'kohop/page.tsx',
  'relectures/page.tsx',
  'evaluations/page.tsx',
  'cercle/page.tsx',
  'parcours/page.tsx',
  'projets/page.tsx',
  'projets/[slug]/page.tsx',
  'contributions/page.tsx',
  'manuscrits/page.tsx',
  'jeunes/page.tsx',
  'mentorat/page.tsx',
  'mentorat/[pairId]/page.tsx',
  'securite/page.tsx',
];

describe('Largeur de contenu de l’espace membre et de l’admin (VIS-013)', () => {
  for (const screen of LIST_SCREENS) {
    it(`espace-membre/${screen} : prend toute la colonne du gabarit`, () => {
      const src = read(
        'app',
        '[locale]',
        '(app)',
        'espace-membre',
        ...screen.split('/'),
      );
      expect(src).not.toMatch(/className="max-w-(3xl|2xl|xl)"/);
      expect(src).not.toMatch(/<MemberPageBody narrow/);
    });
  }

  it('les gabarits membre et admin partagent le jeton de largeur --max', () => {
    expect(read('components', 'member', 'member-shell.tsx')).toContain(
      'max-w-(--max)',
    );
    const admin = read('components', 'admin', 'admin-shell.tsx');
    expect(admin).toContain('max-w-(--max)');
    expect(admin).not.toContain('max-w-[1100px]');
  });

  it('une action destructive du back office se distingue de « Modifier »', () => {
    const shell = read('components', 'admin', 'contenus', 'editor-shell.tsx');
    const start = shell.indexOf('export function ConfirmButton');
    const trigger = shell.slice(start, shell.indexOf('<ConfirmDialog', start));
    expect(trigger).toMatch(/destructive\s*&&\s*'[^']*\btext-bar-5\b/);
  });
});
