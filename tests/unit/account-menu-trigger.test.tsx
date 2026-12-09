// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import fr from '@/messages/fr.json';
import pt from '@/messages/pt.json';
import { AccountMenu } from '@/components/layout/account-menu';

afterEach(cleanup);

// Auth still loading: the component trusts the server's `connecteAuRendu`,
// as on the first paint of a real page.
vi.mock('convex/react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('convex/react')>()),
  useConvexAuth: () => ({ isAuthenticated: false, isLoading: true }),
  useQuery: () => undefined,
}));

vi.mock('@convex-dev/auth/react', () => ({
  useAuthActions: () => ({ signOut: vi.fn() }),
}));

vi.mock('@/i18n/navigation', () => ({
  Link: ({
    children,
    href,
    className,
  }: {
    children: React.ReactNode;
    href: string;
    className?: string;
  }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

// QA VIS-006. Desktop header, signed in: the trigger had a FIXED width
// (52 px, sized for the avatar and chevron alone) while the "Mon compte"
// label was shown from `xl`. Centred in that box, the content overflowed on
// both sides: the avatar slid over the bell, the bell's badge sat on the
// avatar, and the label wrapped to 2-3 lines. Signed out, "Iniciar sesión"
// (es) and "Iniciar sessão" (pt) wrapped the same way. happy-dom does not lay
// out: the test checks the classes that make the layout hold.
function renderMenu(
  connecte: boolean,
  locale: 'fr' | 'pt' = 'fr',
  messages: typeof fr = fr,
) {
  return render(
    <NextIntlClientProvider locale={locale} messages={messages}>
      <AccountMenu connecteAuRendu={connecte} />
    </NextIntlClientProvider>,
  );
}

describe('menu du compte de l’en-tête (VIS-006)', () => {
  it('connecté : le déclencheur s’élargit avec son libellé, sans largeur fixe', () => {
    renderMenu(true);
    const trigger = screen.getByRole('button');
    const classes = trigger.className.split(/\s+/);
    expect(classes).not.toContain('w-[3.25rem]');
    expect(classes).toContain('min-w-[3.25rem]');
    expect(classes).toContain('shrink-0');
  });

  it('connecté : « Mon compte » tient sur une ligne', () => {
    renderMenu(true);
    const label = screen.getByText(fr.auth.accountMenu);
    // `xl:not-sr-only` sets `white-space: normal`: nowrap must be set again
    // at the same breakpoint (emitted after it in the stylesheet).
    expect(label.className.split(/\s+/)).toContain('xl:whitespace-nowrap');
  });

  it('invité (pt) : « Iniciar sessão » tient sur une ligne', () => {
    renderMenu(false, 'pt', pt);
    const link = screen.getByRole('link', { name: pt.auth.signIn });
    expect(link.className.split(/\s+/)).toContain('whitespace-nowrap');
  });
});
