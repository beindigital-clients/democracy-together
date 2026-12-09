// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import fr from '@/messages/fr.json';
import en from '@/messages/en.json';
import es from '@/messages/es.json';
import pt from '@/messages/pt.json';
import ar from '@/messages/ar.json';
import { MobileAccountCard } from '@/components/layout/account-menu';

// ONE ACCOUNT MENU, ONE VOCABULARY (QA INT-013).
//
// The desktop "Mon compte" menu offered "Mes textes", "Sécurité du compte"
// and "Adhésion et paiements"; the phone menu had none of the three. And
// "Adhésion et paiements" opened a page titled "Cotisations et dons". The
// phone menu now lists the same entries as the desktop one, and each entry
// bears the title of the page it opens.

afterEach(cleanup);

const state = vi.hoisted(() => ({ role: 'membre' }));

vi.mock('convex/react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('convex/react')>()),
  useConvexAuth: () => ({ isAuthenticated: true, isLoading: false }),
  useQuery: () => ({
    _id: 'u1',
    name: 'Awa Diop',
    email: 'awa@exemple.test',
    role: state.role,
  }),
}));

vi.mock('@convex-dev/auth/react', () => ({
  useAuthActions: () => ({ signOut: vi.fn() }),
}));

vi.mock('@/i18n/navigation', () => ({
  Link: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

function hrefs() {
  return screen.getAllByRole('link').map((a) => a.getAttribute('href'));
}

function renderCard(role: string) {
  state.role = role;
  render(
    <NextIntlClientProvider locale="fr" messages={fr}>
      <MobileAccountCard onNavigate={() => {}} />
    </NextIntlClientProvider>,
  );
}

describe('menu du compte sur téléphone (INT-013)', () => {
  it('un membre y trouve ses textes, la sécurité et les cotisations', () => {
    renderCard('membre');
    expect(hrefs()).toEqual(
      expect.arrayContaining([
        '/espace-membre/textes',
        '/espace-membre/securite',
        '/espace-membre/cotisations',
      ]),
    );
    expect(
      screen.getByRole('link', { name: fr.payments.memberTitle }),
    ).toBeTruthy();
  });

  it('l’équipe y trouve l’administration, pas les cotisations', () => {
    renderCard('admin');
    expect(hrefs()).toContain('/admin');
    expect(hrefs()).not.toContain('/espace-membre/cotisations');
  });
});

describe.each([
  ['fr', fr],
  ['en', en],
  ['es', es],
  ['pt', pt],
  ['ar', ar],
] as const)('libellés du compte = titres des pages (%s)', (_, m) => {
  it('« cotisations » porte le titre de sa page, dans les deux menus', () => {
    expect(m.auth.accountPayments).toBe(m.payments.memberTitle);
    expect(m.member.navPayments).toBe(m.payments.memberTitle);
  });

  it('« sécurité » et « mes textes » portent le titre de leur page', () => {
    expect(m.auth.accountSecurity).toBe(m.member.securityTitle);
    expect(m.auth.accountPublications).toBe(m.member.myTextsTitle);
  });
});
