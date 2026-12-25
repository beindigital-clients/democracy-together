import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { documentAvailability } from '@/lib/publications';
import fr from '@/messages/fr.json';
import en from '@/messages/en.json';
import es from '@/messages/es.json';
import pt from '@/messages/pt.json';
import ar from '@/messages/ar.json';

// INT-006 (QA 09/12): /bibliotheque/etat-democratie-afrique-europe announced
// "Rapport · 88 pages · Accès ouvert" with nothing to read or download — the
// demo publications have no attached file. Open access must only be
// advertised when there is a document to open; otherwise the page says
// plainly that the document is not online yet.

describe('fiche de publication : état du document (INT-006)', () => {
  it('« accès ouvert » seulement quand un fichier est joint', () => {
    expect(
      documentAvailability({
        access: 'open',
        locked: false,
        fileUrl: 'https://x.convex.cloud/api/storage/abc',
      }),
    ).toBe('open');
  });

  it('sans fichier, la fiche annonce un document à venir, pas un accès ouvert', () => {
    expect(
      documentAvailability({ access: 'open', locked: false, fileUrl: null }),
    ).toBe('pending');
  });

  it('une publication réservée reste « membres », fichier ou non', () => {
    expect(
      documentAvailability({ access: 'members', locked: true, fileUrl: null }),
    ).toBe('members');
    expect(
      documentAvailability({
        access: 'members',
        locked: false,
        fileUrl: 'https://x.convex.cloud/api/storage/abc',
      }),
    ).toBe('members');
  });

  it('le libellé « document à venir » existe dans les cinq langues', () => {
    for (const messages of [fr, en, es, pt, ar]) {
      const label = (
        messages.library.detail as Record<string, string | undefined>
      ).fileComing;
      expect(label?.trim()).toBeTruthy();
    }
  });

  it('le badge de la fiche suit l’état du document, pas seulement le droit d’accès', () => {
    const page = readFileSync(
      join(
        process.cwd(),
        'src',
        'app',
        '[locale]',
        '(app)',
        'bibliotheque',
        '[slug]',
        'page.tsx',
      ),
      'utf8',
    );
    expect(page).toMatch(/documentAvailability\(/);
    expect(page).toMatch(/td\('fileComing'\)/);
  });
});
