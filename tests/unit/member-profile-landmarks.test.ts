import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import fr from '@/messages/fr.json';
import en from '@/messages/en.json';
import es from '@/messages/es.json';
import pt from '@/messages/pt.json';
import ar from '@/messages/ar.json';

// A11Y-004 (QA 09/12): /fr/espace-membre/profil held two <aside> regions
// with no name — the member area column (member-shell) and the profile
// preview column (profile-editor) — axe landmark-unique. Each now carries
// its own aria-label, from a message present in the five locales. Rendering
// both needs the whole signed-in shell; the test reads the two components
// for the label each <aside> sets.

const src = (file: string) =>
  readFileSync(join(process.cwd(), 'src/components', file), 'utf8');

const ASIDES = [
  { file: 'member/member-shell.tsx', ns: 'member', key: 'sidebarLabel' },
  { file: 'social/profile-editor.tsx', ns: 'profile', key: 'asideLabel' },
] as const;

const LOCALES = { fr, en, es, pt, ar } as Record<
  string,
  Record<string, Record<string, unknown>>
>;

describe('Profil membre — régions <aside> nommées (A11Y-004)', () => {
  for (const { file, ns, key } of ASIDES) {
    it(`${file} : l'<aside> porte un aria-label traduit`, () => {
      const asides = [...src(file).matchAll(/<aside\b[^>]*>/g)].map(
        (m) => m[0],
      );
      expect(asides.length).toBeGreaterThan(0);
      for (const tag of asides)
        expect(tag).toMatch(new RegExp(`aria-label=\\{t\\w*\\('${key}'\\)\\}`));
      for (const [loc, messages] of Object.entries(LOCALES))
        expect(messages[ns]?.[key], `${loc}.${ns}.${key}`).toBeTruthy();
    });
  }

  it('les deux noms diffèrent dans chaque langue', () => {
    for (const messages of Object.values(LOCALES))
      expect(messages.member.sidebarLabel).not.toBe(
        messages.profile.asideLabel,
      );
  });
});
