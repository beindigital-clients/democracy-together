// @vitest-environment happy-dom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import fr from '@/messages/fr.json';

afterEach(cleanup);

// Member messaging, INT-019 (pre-launch QA, 09/12): with no conversation,
// the page offered three identical "Nouveau message" links (list header,
// list empty state, right pane). One primary action remains.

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

describe('Messagerie vide (INT-019)', () => {
  it('un seul lien « Nouveau message » quand il n’y a aucune conversation', () => {
    afficher();
    expect(
      screen.getAllByRole('link', { name: 'Nouveau message' }),
    ).toHaveLength(1);
  });

  it('avec des conversations, le raccourci de l’en-tête reste', () => {
    convex.queries.set('social/messages:listConversations', [
      {
        conversationId: 'c1',
        other: { displayName: 'Awa', photoUrl: null },
        lastMessageAt: Date.now(),
        unreadCount: 0,
        blocked: false,
        preview: { text: 'Bonjour', fromMe: false, removed: false },
      },
    ]);
    afficher();
    expect(
      screen.getAllByRole('link', { name: 'Nouveau message' }).length,
    ).toBeGreaterThanOrEqual(1);
  });
});
