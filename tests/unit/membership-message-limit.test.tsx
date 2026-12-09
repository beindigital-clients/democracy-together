// @vitest-environment happy-dom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import {
  render,
  screen,
  cleanup,
  fireEvent,
  waitFor,
} from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { FIELD_MAX } from '@convex/lib/validation';
import fr from '@/messages/fr.json';

// QA FON-005 — a presentation over FIELD_MAX.body characters ended in "L'envoi
// a échoué. Réessayez dans un instant.", an invitation to retry a request the
// server will always refuse. The form now shows the limit and a counter, and
// names the rule on the field.

afterEach(cleanup);

const convex = vi.hoisted(() => ({
  calls: [] as unknown[],
  error: null as Error | null,
}));

vi.mock('convex/react', () => ({
  useAction: () => (args: unknown) => {
    convex.calls.push(args);
    return convex.error ? Promise.reject(convex.error) : Promise.resolve(null);
  },
}));

vi.mock('@/lib/recaptcha', () => ({
  useRecaptcha: () => () => Promise.resolve('jeton'),
}));

const { MembershipForm } =
  await import('@/components/membership/membership-form');

const tooLong = fr.membership.errMessageTooLong.replace(
  '{max}',
  String(FIELD_MAX.body),
);

function fill(message: string) {
  fireEvent.change(screen.getByLabelText(/Nom du think tank/), {
    target: { value: 'Institut Démo Sahel' },
  });
  fireEvent.change(screen.getByLabelText(/E-mail de contact/), {
    target: { value: 'contact@institut-sahel.org' },
  });
  fireEvent.change(screen.getByLabelText(/^Pays/), {
    target: { value: 'Sénégal' },
  });
  fireEvent.change(screen.getByLabelText(/^Présentation/), {
    target: { value: message },
  });
  fireEvent.click(
    screen.getByRole('button', { name: 'Envoyer ma candidature' }),
  );
}

function renderForm() {
  render(
    <NextIntlClientProvider locale="fr" messages={fr}>
      <MembershipForm />
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  convex.calls = [];
  convex.error = null;
});

describe('Adhésion — limite de la présentation', () => {
  it('borne le champ et affiche un compteur', () => {
    renderForm();
    const field = screen.getByLabelText(/^Présentation/);
    expect(field.getAttribute('maxlength')).toBe(String(FIELD_MAX.body));
    fireEvent.change(field, { target: { value: 'Bonjour' } });
    expect(screen.getByText(/^7\s\/\s4\s000 caractères$/u)).toBeTruthy();
  });

  it('refuse un texte trop long sur le champ, sans envoyer', async () => {
    renderForm();
    fill('a'.repeat(FIELD_MAX.body + 1));
    expect(await screen.findByText(tooLong)).toBeTruthy();
    expect(convex.calls).toHaveLength(0);
    expect(screen.queryByText(fr.membership.errorGeneric)).toBeNull();
  });

  it('traduit le refus INVALID_MESSAGE du serveur par la règle', async () => {
    convex.error = new Error(
      '[CONVEX A(organizations:submitApplication)] Uncaught Error: INVALID_MESSAGE',
    );
    renderForm();
    fill('Une présentation courte.');
    await waitFor(() => expect(convex.calls).toHaveLength(1));
    expect(await screen.findByText(tooLong)).toBeTruthy();
    expect(screen.queryByText(fr.membership.errorGeneric)).toBeNull();
  });
});
