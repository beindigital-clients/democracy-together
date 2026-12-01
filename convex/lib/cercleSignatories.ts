// THE PEOPLE AN INVITATION TO THE CERCLE CAN COME FROM.
//
// Each member sends the letter to their own contacts, under their name. The
// invitation leaves from the association's address with a banner naming the
// person it comes from ("de la part de"); their personal address appears
// nowhere. A contact of the imported list carries the key of that person.
//
// Adding a signatory: one entry here (key, name, title in each language the
// letter exists in), and the import, the banner and the signature follow.

import type { SiteLocale } from './locales';

export type Signatory = {
  key: string;
  name: string;
  // The title under the signature, in the languages of the letter. Other
  // languages use the English one.
  title: { fr: string; en: string };
};

export const CERCLE_SIGNATORIES: readonly Signatory[] = [
  {
    key: 'philippe-kourilsky',
    name: 'Philippe Kourilsky',
    title: {
      fr: 'Cofondateur de Democracy Together',
      en: 'Co-founder of Democracy Together',
    },
  },
  {
    key: 'abdou-samb',
    name: 'Abdou Samb',
    title: {
      fr: 'Cofondateur de Democracy Together',
      en: 'Co-founder of Democracy Together',
    },
  },
];

const BY_KEY = new Map(CERCLE_SIGNATORIES.map((s) => [s.key, s]));

export function signatoryByKey(key: string | undefined): Signatory | null {
  return key ? (BY_KEY.get(key) ?? null) : null;
}

function fold(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Finds a signatory from what a person typed in a spreadsheet: the key
 * ("abdou-samb") or the name ("Abdou Samb"), whatever the accents or case.
 * Null when the text names nobody the association knows.
 */
export function findSignatory(text: string): Signatory | null {
  const wanted = fold(text);
  if (!wanted) return null;
  return (
    CERCLE_SIGNATORIES.find(
      (s) => s.key === wanted || fold(s.name) === wanted,
    ) ?? null
  );
}

/** The signatory's title in a language (English for those without a letter). */
export function signatoryTitle(s: Signatory, loc: SiteLocale): string {
  return loc === 'fr' ? s.title.fr : s.title.en;
}
