// @vitest-environment happy-dom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import fr from '@/messages/fr.json';

// SIGN-IN BY CODE: THE ADDRESS CAN BE CORRECTED (QA INT-011).
//
// At the code step, only "Se connecter", "Renvoyer le code" and "Rejoindre"
// were left: a mistyped address could only be fixed by reloading the page.
// A "change address" action now returns to the address step, address kept.
// And "Code invalide ou expiré." was a global message: it is now the code
// field's own error (aria-invalid, described by the message).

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

const calls = vi.hoisted(() => ({ signIn: vi.fn() }));

vi.mock('convex/react', () => ({
  useMutation: () => vi.fn().mockResolvedValue(null),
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

const TYPO = 'quelquun@exemlpe.test';

beforeEach(() => {
  calls.signIn.mockReset();
});

async function reachCodeStep() {
  calls.signIn.mockResolvedValue({ started: true });
  render(
    <NextIntlClientProvider locale="fr" messages={fr}>
      <OtpSignInPage />
    </NextIntlClientProvider>,
  );
  fireEvent.change(screen.getByLabelText(/^E-mail/), {
    target: { value: TYPO },
  });
  fireEvent.click(screen.getByRole('button', { name: fr.auth.otpCta }));
  await screen.findByRole('heading', { name: fr.auth.otpVerifyTitle });
}

describe('Connexion par code — étape du code', () => {
  it('permet de revenir corriger l’adresse, qui reste saisie', async () => {
    await reachCodeStep();
    fireEvent.click(screen.getByRole('button', { name: fr.auth.changeEmail }));
    await screen.findByRole('heading', { name: fr.auth.otpTitle });
    expect(screen.getByLabelText<HTMLInputElement>(/^E-mail/).value).toBe(TYPO);
  });

  it('relie « code invalide » au champ du code', async () => {
    await reachCodeStep();
    calls.signIn.mockRejectedValue(new Error('Invalid code'));
    const code = screen.getByLabelText(new RegExp(`^${fr.auth.code}`));
    fireEvent.change(code, { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: fr.auth.otpVerifyCta }));
    const message = await screen.findByText(fr.auth.errorCode);
    const field = screen.getByLabelText(new RegExp(`^${fr.auth.code}`));
    expect(field.getAttribute('aria-invalid')).toBe('true');
    expect(field.getAttribute('aria-describedby') ?? '').toContain(
      message.closest('[id]')?.id ?? '∅',
    );
  });
});
