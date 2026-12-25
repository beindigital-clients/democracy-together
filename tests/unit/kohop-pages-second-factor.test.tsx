// @vitest-environment happy-dom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import type { ComponentType } from 'react';
import { render, cleanup, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import fr from '@/messages/fr.json';

// KOHOP SCREENS AND A PENDING SECOND FACTOR (QA INT-101).
//
// A session that has not presented its second factor is refused everything
// by the server (`TWO_FACTOR_REQUIRED`). Every private screen sits behind
// `AuthGate`, which reads `accounts.sessionState` and sends such a session to
// the code entry, then back. The four KOHOP screens (author list and file,
// reviewer list and assignment) did not: the file pages crashed on the
// refused query ("Une erreur est survenue") and the list pages opened.
// Here the session is signed in with its second factor pending, and every
// KOHOP query throws the server's refusal.

afterEach(cleanup);

const nav = vi.hoisted(() => ({
  replace: vi.fn(),
  pathname: '/espace-membre/kohop',
}));

vi.mock('convex/react', async () => {
  const { getFunctionName } = await import('convex/server');
  return {
    Authenticated: ({ children }: { children: React.ReactNode }) => children,
    Unauthenticated: () => null,
    AuthLoading: () => null,
    useConvex: () => ({
      connectionState: () => ({ isWebSocketConnected: true }),
    }),
    useQuery: (ref: unknown, args: unknown) => {
      if (args === 'skip') return undefined;
      const name = getFunctionName(ref as never);
      if (name === 'accounts:sessionState') {
        return { state: 'second_factor_required' };
      }
      if (name === 'users:current') {
        return { _id: 'u1', role: 'membre', kohopAuthor: true };
      }
      throw new Error('TWO_FACTOR_REQUIRED');
    },
    useMutation: () => () => Promise.resolve(),
    useAction: () => () => Promise.resolve(),
    usePaginatedQuery: () => ({
      results: [],
      status: 'Exhausted',
      loadMore: () => {},
    }),
  };
});

vi.mock('@convex-dev/auth/react', () => ({
  useAuthActions: () => ({ signOut: () => Promise.resolve() }),
}));

vi.mock('@/i18n/navigation', () => ({
  Link: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
  useRouter: () => ({ replace: nav.replace, push: vi.fn() }),
  usePathname: () => nav.pathname,
}));

vi.mock('next/navigation', () => ({
  useParams: () => ({ id: 'x1' }),
}));

const pages: [string, () => Promise<{ default: ComponentType }>][] = [
  [
    '/espace-membre/kohop',
    () => import('@/app/[locale]/(app)/espace-membre/kohop/page'),
  ],
  [
    '/espace-membre/kohop/x1',
    () => import('@/app/[locale]/(app)/espace-membre/kohop/[id]/page'),
  ],
  [
    '/espace-membre/relectures',
    () => import('@/app/[locale]/(app)/espace-membre/relectures/page'),
  ],
  [
    '/espace-membre/relectures/x1',
    () => import('@/app/[locale]/(app)/espace-membre/relectures/[id]/page'),
  ],
];

beforeEach(() => {
  nav.replace.mockClear();
});

describe('Écrans KOHOP — second facteur en attente', () => {
  it.each(pages)(
    '%s renvoie vers la saisie du code, sans planter',
    async (path, load) => {
      nav.pathname = path;
      const { default: Page } = await load();
      render(
        <NextIntlClientProvider locale="fr" messages={fr}>
          <Page />
        </NextIntlClientProvider>,
      );
      await waitFor(() =>
        expect(nav.replace).toHaveBeenCalledWith(
          `/connexion/deux-facteurs?suite=${encodeURIComponent(path)}`,
        ),
      );
    },
  );
});
