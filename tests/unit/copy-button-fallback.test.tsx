// @vitest-environment happy-dom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import {
  render,
  screen,
  cleanup,
  fireEvent,
  act,
} from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import fr from '@/messages/fr.json';
import { CiteBlock } from '@/components/library/cite-block';
import { CopyButton } from '@/components/library/copy-button';

// COPY BUTTONS WHEN THE CLIPBOARD IS REFUSED (QA INT-020).
//
// When the browser refused the clipboard, the copy buttons said nothing
// (empty `catch`): the reader believed the text was copied. They now say the
// copy failed and select the text so the reader can copy it by hand.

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

describe('Boutons de copie — presse-papiers refusé', () => {
  it('annonce l’échec et sélectionne la citation pour une copie manuelle', async () => {
    writeText.mockRejectedValue(new Error('NotAllowedError'));
    renderBlock();

    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: fr.library.detail.citeCopy }),
      );
    });

    expect(
      screen.getByRole('button', { name: fr.library.detail.copyFailed }),
    ).toBeTruthy();
    expect(window.getSelection()?.toString()).toBe(CITATIONS.apa);
  });

  it('garde le libellé « copié » quand la copie réussit', async () => {
    writeText.mockResolvedValue(undefined);
    render(
      <CopyButton text="abc" copiedLabel="Copié" failedLabel="Échec">
        Copier
      </CopyButton>,
    );
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copier' }));
    });
    expect(screen.getByRole('button', { name: 'Copié' })).toBeTruthy();
  });
});
