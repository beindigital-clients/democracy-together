// @vitest-environment happy-dom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import fr from '@/messages/fr.json';

afterEach(cleanup);

// Member messaging, INT-110 (pre-launch QA, 09/12): an account WITHOUT a
// profile searched and picked a recipient, and only then learned it could
// not write. "Nouveau message" now says so first, with the link to create
// the profile.

const convex = vi.hoisted(() => ({
  queries: new Map<string, unknown>(),
}));
const nav = vi.hoisted(() => ({ params: new URLSearchParams() }));

vi.mock('convex/react', async () => {
  const { getFunctionName } = await import('convex/server');
  return {
    useQuery: (ref: unknown, args: unknown) =>
      args === 'skip'
        ? undefined
        : convex.queries.get(getFunctionName(ref as never)),
    useMutation: () => () => Promise.resolve(),
  };
});

vi.mock('next/navigation', () => ({
  useSearchParams: () => nav.params,
}));

vi.mock('@/i18n/navigation', () => ({
  Link: ({
    children,
    href,
    ...rest
  }: {
    children: ReactNode;
    href: string;
    [key: string]: unknown;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => '/espace-membre/messages',
}));

const { MessagesApp } = await import('@/components/social/messages-app');

beforeEach(() => {
  nav.params = new URLSearchParams();
  convex.queries.clear();
  convex.queries.set('users:current', { _id: 'u1', role: 'membre' });
  convex.queries.set('social/profiles:getMine', {
    exists: true,
    handle: 'moi',
  });
  convex.queries.set('social/messages:listConversations', []);
});

function afficher() {
  render(
    <NextIntlClientProvider locale="fr" messages={fr}>
      <MessagesApp />
    </NextIntlClientProvider>,
  );
}

describe('Nouveau message sans profil (INT-110)', () => {
  it('le dit dès l’ouverture, avec le lien vers la création du profil, sans recherche', () => {
    convex.queries.set('social/profiles:getMine', { exists: false });
    nav.params = new URLSearchParams('new=1');
    afficher();
    expect(document.body.textContent).toContain(fr.messages.profileRequired);
    expect(
      screen
        .getByRole('link', { name: fr.messages.profileCta })
        .getAttribute('href'),
    ).toBe('/espace-membre/profil');
    expect(
      screen.queryByRole('searchbox', { name: fr.messages.toPlaceholder }),
    ).toBeNull();
  });

  it('avec un profil, la recherche de destinataire s’ouvre normalement', () => {
    nav.params = new URLSearchParams('new=1');
    afficher();
    expect(
      screen.getByRole('searchbox', { name: fr.messages.toPlaceholder }),
    ).toBeTruthy();
  });
});
