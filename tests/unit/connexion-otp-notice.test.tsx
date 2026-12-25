// @vitest-environment happy-dom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import fr from '@/messages/fr.json';

// THE "NO ACCOUNT" NOTICE NO LONGER DEPENDS ON A REFUSAL (QA SEC-001).
//
// The server now answers a code request for an unknown address exactly as for
// a known one (`{ started: true }`, convex/auth.ts). The screen used to ask for
// the "no account for this address" e-mail only when its request failed: with
// the refusal gone, the owner of an unknown address would hear nothing at all.
// The screen asks every time; the server alone decides whether a notice goes
// out (convex/accountNotices.ts), and says nothing back.

// `input-otp` schedules timers (up to 50 ms) that it does not cancel on unmount.
// Left alone they fire after the happy-dom environment is torn down and fail the
// whole run with "window is not defined" (see tests/unit/field.test.tsx, audit
// F-01), most often in shuffled order. These tests need real timers for
// `findBy*`, so instead of fake ones we wait the timers out while the
// environment is still alive.
afterEach(async () => {
  cleanup();
  await new Promise((resolve) => setTimeout(resolve, 60));
});

const calls = vi.hoisted(() => ({
  signIn: vi.fn(),
  requestNotice: vi.fn(),
}));

vi.mock('convex/react', () => ({
  useMutation: () => calls.requestNotice,
  useConvexAuth: () => ({ isAuthenticated: false, isLoading: false }),
}));

vi.mock('@convex-dev/auth/react', () => ({
  useAuthActions: () => ({ signIn: calls.signIn }),
}));

vi.mock('@/i18n/navigation', () => ({
  Link: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));

const { default: OtpSignInPage } =
  await import('@/app/[locale]/(app)/connexion-otp/page');

const ADDRESS = 'quelquun@exemple.test';

beforeEach(() => {
  calls.signIn.mockReset();
  calls.requestNotice.mockReset();
  calls.requestNotice.mockResolvedValue(null);
});

function askForCode() {
  render(
    <NextIntlClientProvider locale="fr" messages={fr}>
      <OtpSignInPage />
    </NextIntlClientProvider>,
  );
  fireEvent.change(screen.getByLabelText(/^E-mail/), {
    target: { value: ADDRESS },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Recevoir un code' }));
}

describe('Connexion par code — avis « aucun compte »', () => {
  it('est demandé quand le serveur répond « code envoyé »', async () => {
    calls.signIn.mockResolvedValue({ started: true });
    askForCode();
    await screen.findByRole('heading', { name: 'Saisissez le code' });
    expect(calls.requestNotice).toHaveBeenCalledWith({
      email: ADDRESS,
      purpose: 'signin',
      locale: 'fr',
    });
  });

  it("n'est pas demandé quand l'envoi est plafonné", async () => {
    calls.signIn.mockRejectedValue(new Error('RATE_LIMITED'));
    askForCode();
    await screen.findByText(/Trop de codes demandés/);
    expect(calls.requestNotice).not.toHaveBeenCalled();
  });
});
