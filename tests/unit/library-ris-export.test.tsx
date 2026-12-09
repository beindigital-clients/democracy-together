// @vitest-environment happy-dom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import fr from '@/messages/fr.json';
import { CiteBlock } from '@/components/library/cite-block';

// "EXPORTER EN RIS" DOWNLOADS A FILE (QA FON-106).
//
// The button promised a file but only copied the RIS text to the clipboard.
// A reference manager (Zotero, EndNote) imports a FILE: the button now
// downloads `<slug>.ris`.

const CITATIONS = {
  apa: 'Diallo, A. (2026). Titre de test. Democracy Together.',
  bibtex: '@report{diallo2026, title={Titre de test}}',
  ris: 'TY  - RPRT\nAU  - Diallo, A.\nTI  - Titre de test\nER  - ',
};

const writeText = vi.fn();

beforeEach(() => {
  writeText.mockReset();
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function renderBlock() {
  render(
    <NextIntlClientProvider locale="fr" messages={fr}>
      <CiteBlock citations={CITATIONS} risFileName="titre-de-test.ris" />
    </NextIntlClientProvider>,
  );
}

describe('Bloc « Citer cette publication » — export RIS', () => {
  it('télécharge un fichier .ris au lieu de copier le texte', async () => {
    const blobs: Blob[] = [];
    URL.createObjectURL = vi.fn((b: Blob) => {
      blobs.push(b);
      return 'blob:ris';
    });
    URL.revokeObjectURL = vi.fn();
    const downloads: { download: string; href: string }[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      downloads.push({ download: this.download, href: this.href });
    });

    renderBlock();
    fireEvent.click(
      screen.getByRole('button', { name: fr.library.detail.citeExportRis }),
    );

    expect(downloads).toEqual([
      { download: 'titre-de-test.ris', href: 'blob:ris' },
    ]);
    expect(await blobs[0].text()).toBe(CITATIONS.ris);
    expect(writeText).not.toHaveBeenCalled();
  });
});
