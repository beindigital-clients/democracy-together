// @vitest-environment happy-dom
import { describe, it, expect, vi, afterEach } from 'vitest';
import type { ReactNode } from 'react';
import { render, cleanup } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import fr from '@/messages/fr.json';

// QA PERF-002: on /fr/espace-membre and /fr/admin the footer jumped when the
// data arrived (CLS 0.5 to 0.74, mobile and desktop). While loading, both
// shells were a single "Chargement…" line, so the footer sat in the middle
// of the screen, then was pushed down by the content.
//
// Both shells now reserve at least one viewport of height in EVERY state
// (loading and loaded): the footer starts below the fold and stays there,
// so the arrival of the content moves nothing the visitor can see.
// happy-dom has no layout engine: the reservation is checked through the
// `min-h-dvh` utility the shell carries, the closest observable seam.

afterEach(cleanup);

const auth = vi.hoisted(() => ({ state: 'loading' }));

vi.mock('convex/react', () => ({
  AuthLoading: ({ children }: { children: ReactNode }) =>
    auth.state === 'loading' ? children : null,
  Authenticated: ({ children }: { children: ReactNode }) =>
    auth.state === 'in' ? children : null,
  Unauthenticated: () => null,
  useConvex: () => ({
    connectionState: () => ({ isWebSocketConnected: true }),
  }),
  useConvexAuth: () => ({
    isAuthenticated: auth.state === 'in',
    isLoading: auth.state === 'loading',
  }),
  // Every read is still on its way.
  useQuery: () => undefined,
}));
vi.mock('@convex-dev/auth/react', () => ({
  useAuthActions: () => ({ signOut: async () => {} }),
}));
vi.mock('@/i18n/navigation', () => ({
  Link: ({ children }: { children: ReactNode }) => children,
  usePathname: () => '/admin',
  useRouter: () => ({ replace() {}, push() {}, refresh() {} }),
}));

const { AdminShell } = await import('@/components/admin/admin-shell');
const { MemberShell } = await import('@/components/member/member-shell');

function renderIn(node: ReactNode) {
  return render(
    <NextIntlClientProvider locale="fr" messages={fr} timeZone="UTC">
      {node}
    </NextIntlClientProvider>,
  );
}

function reservesViewport(container: HTMLElement) {
  return (container.firstElementChild as HTMLElement).classList.contains(
    'min-h-dvh',
  );
}

describe('private shells keep the footer below the fold (PERF-002)', () => {
  it.each(['loading', 'in'] as const)(
    'admin shell reserves a viewport of height (session %s)',
    (state) => {
      auth.state = state;
      const { container } = renderIn(
        <AdminShell>
          <p>content</p>
        </AdminShell>,
      );
      expect(reservesViewport(container)).toBe(true);
    },
  );

  it('member shell reserves a viewport of height while its reads load', () => {
    auth.state = 'loading';
    const { container } = renderIn(
      <MemberShell>
        <p>content</p>
      </MemberShell>,
    );
    expect(reservesViewport(container)).toBe(true);
  });
});
