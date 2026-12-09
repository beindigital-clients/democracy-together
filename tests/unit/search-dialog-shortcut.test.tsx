// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import messages from '@/messages/fr.json';
import { SearchDialog } from '@/components/layout/search-dialog';

afterEach(cleanup);

vi.mock('convex/react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('convex/react')>()),
  useQuery: () => undefined,
}));

vi.mock('@/i18n/navigation', () => ({
  Link: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

// QA INT-007. Below 1120 px the header's desktop cluster is
// `hidden min-[1120px]:flex`, and the search palette was mounted inside it:
// Ctrl/Cmd+K opened an aria-modal dialog of height 0 that kept the focus
// outside and locked the page scroll until Escape. happy-dom does not lay
// out, so the test checks the contract that makes it visible: the open
// dialog is NOT a descendant of the hidden wrapper, and the input inside it
// has the focus.
function renderInHiddenWrapper() {
  return render(
    <NextIntlClientProvider locale="fr" messages={messages}>
      <div data-testid="wrapper" className="hidden min-[1120px]:flex">
        <SearchDialog />
      </div>
    </NextIntlClientProvider>,
  );
}

describe('recherche ⌘K / Ctrl+K sous 1120 px (INT-007)', () => {
  it('le dialogue s’ouvre hors du conteneur masqué et prend le focus', () => {
    renderInHiddenWrapper();
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true });

    const dialog = screen.getByRole('dialog');
    expect(screen.getByTestId('wrapper').contains(dialog)).toBe(false);
    expect(document.activeElement).toBe(screen.getByRole('combobox'));
  });

  it('Échap ferme et rend le focus à l’élément qui l’avait', () => {
    renderInHiddenWrapper();
    const before = document.createElement('button');
    document.body.appendChild(before);
    before.focus();

    fireEvent.keyDown(document, { key: 'k', metaKey: true });
    fireEvent.keyDown(document, { key: 'Escape' });

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(before);
    expect(document.body.style.overflow).toBe('');
    before.remove();
  });

  it('un second ⌘K pendant l’ouverture garde l’élément à qui rendre le focus', () => {
    renderInHiddenWrapper();
    const before = document.createElement('button');
    document.body.appendChild(before);
    before.focus();

    fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
    fireEvent.keyDown(document, { key: 'Escape' });

    expect(document.activeElement).toBe(before);
    before.remove();
  });

  it('rend au body le blocage de défilement posé avant l’ouverture', () => {
    renderInHiddenWrapper();
    // Another scroll lock (e.g. the mobile nav) is already held.
    document.body.style.overflow = 'hidden';

    fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
    fireEvent.keyDown(document, { key: 'Escape' });

    expect(document.body.style.overflow).toBe('hidden');
    document.body.style.overflow = '';
  });
});
