// @vitest-environment happy-dom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import fr from '@/messages/fr.json';

afterEach(cleanup);

// INT-010 (pre-launch QA, 09/12): "Créer le compte" with no address showed
// "La création a échoué. Vérifiez l'adresse." at the bottom of the form, as if
// the server had refused something, and left focus on the button. The
// address is now checked before any call, and the message goes UNDER the
// field, which takes focus.

const convex = vi.hoisted(() => ({
  mutation: vi.fn((_args?: unknown) =>
    Promise.resolve({ created: true, emailMode: 'resend' }),
  ),
}));

vi.mock('convex/react', () => ({
  useQuery: () => [],
  useMutation: () => convex.mutation,
}));

const { CreateAccountForm } =
  await import('@/components/admin/create-account-form');

beforeEach(() => convex.mutation.mockClear());

function afficher() {
  render(
    <NextIntlClientProvider locale="fr" messages={fr}>
      <CreateAccountForm />
    </NextIntlClientProvider>,
  );
  return screen.getByLabelText('Adresse e-mail');
}

describe('Créer un compte — adresse vérifiée avant l’envoi (INT-010)', () => {
  it('adresse vide : message sous le champ, champ invalide et focalisé, aucun appel', () => {
    const field = afficher();
    fireEvent.click(screen.getByRole('button', { name: 'Créer le compte' }));
    expect(convex.mutation).not.toHaveBeenCalled();
    expect(field.getAttribute('aria-invalid')).toBe('true');
    const describedBy = field.getAttribute('aria-describedby') ?? '';
    const message = describedBy
      .split(' ')
      .map((id) => document.getElementById(id)?.textContent)
      .join(' ');
    expect(message).toContain('Saisissez une adresse e-mail.');
    expect(document.activeElement).toBe(field);
    expect(
      screen.queryByText("La création a échoué. Vérifiez l'adresse."),
    ).toBeNull();
  });

  it('adresse mal formée : message dédié sous le champ', () => {
    const field = afficher();
    fireEvent.change(field, { target: { value: 'pas-une-adresse' } });
    fireEvent.click(screen.getByRole('button', { name: 'Créer le compte' }));
    expect(convex.mutation).not.toHaveBeenCalled();
    expect(field.getAttribute('aria-invalid')).toBe('true');
    expect(document.body.textContent).toContain(
      'Cette adresse e-mail n’est pas valide.',
    );
  });

  it('adresse valide : la création part', () => {
    const field = afficher();
    fireEvent.change(field, { target: { value: 'nouveau@test.org' } });
    fireEvent.click(screen.getByRole('button', { name: 'Créer le compte' }));
    expect(convex.mutation).toHaveBeenCalledTimes(1);
  });
});
