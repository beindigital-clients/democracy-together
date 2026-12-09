// @vitest-environment happy-dom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import fr from '@/messages/fr.json';

afterEach(cleanup);

// INT-021 (pre-launch QA, 09/12): "Choisir dans la médiathèque" on an empty
// library answered "Aucun média ne correspond." although nothing had been
// searched. An empty library now says so, with a link to the media library;
// "no match" stays for an actual search.

const convex = vi.hoisted(() => ({ list: [] as unknown[] }));

vi.mock('convex/react', () => ({
  useQuery: (_ref: unknown, args: unknown) =>
    args === 'skip' ? undefined : convex.list,
}));

const { MediaPicker } =
  await import('@/components/admin/contenus/media-picker');

beforeEach(() => {
  convex.list = [];
});

function ouvrir() {
  render(
    <NextIntlClientProvider locale="fr" messages={fr}>
      <MediaPicker label="Visuel" value={undefined} onChange={() => {}} />
    </NextIntlClientProvider>,
  );
  fireEvent.click(
    screen.getByRole('button', { name: 'Choisir dans la médiathèque' }),
  );
}

describe('Sélecteur de média — médiathèque vide (INT-021)', () => {
  it('sans recherche : « médiathèque vide », avec un lien vers la médiathèque', () => {
    ouvrir();
    expect(document.body.textContent).toContain(fr.contentAdmin.md_pickerEmpty);
    expect(document.body.textContent).not.toContain(fr.contentAdmin.md_empty);
    const link = screen.getByRole('link', {
      name: fr.contentAdmin.md_pickerEmptyLink,
    });
    expect(link.getAttribute('href')).toBe('/fr/admin/contenus/medias');
  });

  it('avec une recherche sans résultat : « aucun média ne correspond »', () => {
    ouvrir();
    fireEvent.change(screen.getByRole('searchbox'), {
      target: { value: 'affiche' },
    });
    expect(document.body.textContent).toContain(fr.contentAdmin.md_empty);
    expect(document.body.textContent).not.toContain(
      fr.contentAdmin.md_pickerEmpty,
    );
  });
});
