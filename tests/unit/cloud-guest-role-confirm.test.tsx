// @vitest-environment happy-dom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import {
  render,
  screen,
  fireEvent,
  cleanup,
  act,
} from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import fr from '@/messages/fr.json';
import { chooseOption } from './_choice';

afterEach(cleanup);

// INT-107 (pre-launch QA, 09/12): in the cloud space, changing a guest's role
// from the list applied at once — raising a reader to manager included —
// while removing a guest was confirmed. A role change now goes through the
// same ConfirmDialog, which names the guest and the new role.

const convex = vi.hoisted(() => ({
  guests: [] as unknown[],
  mutation: vi.fn((_args?: unknown) => Promise.resolve()),
}));

vi.mock('convex/react', () => ({
  useQuery: () => convex.guests,
  useMutation: () => convex.mutation,
}));

const { CloudGuests } = await import('@/components/admin/cloud/cloud-guests');
const { ActionFeedbackProvider } =
  await import('@/components/admin/action-feedback');

const EMAIL = 'invite@democracytogether.test';

beforeEach(() => {
  convex.mutation.mockClear();
  convex.guests = [
    { _id: 'g1', email: EMAIL, role: 'reader', addedAt: 1_700_000_000_000 },
  ];
});

function afficher() {
  render(
    <NextIntlClientProvider locale="fr" messages={fr}>
      <ActionFeedbackProvider>
        <CloudGuests />
      </ActionFeedbackProvider>
    </NextIntlClientProvider>,
  );
}

describe('Espace cloud — changer le rôle d’un invité (INT-107)', () => {
  it('choisir un rôle n’applique rien : une confirmation nomme l’invité et le rôle', () => {
    afficher();
    chooseOption(
      screen.getByRole('combobox', { name: `Rôle de ${EMAIL}` }),
      'Gestionnaire',
    );
    expect(convex.mutation).not.toHaveBeenCalled();
    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain(EMAIL);
    expect(dialog.textContent).toContain('Gestionnaire');
  });

  it('annuler ne change rien', () => {
    afficher();
    chooseOption(
      screen.getByRole('combobox', { name: `Rôle de ${EMAIL}` }),
      'Contributeur',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(convex.mutation).not.toHaveBeenCalled();
  });

  it('confirmer applique le rôle choisi et l’annonce', async () => {
    afficher();
    chooseOption(
      screen.getByRole('combobox', { name: `Rôle de ${EMAIL}` }),
      'Contributeur',
    );
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Changer le rôle' }));
    });
    expect(convex.mutation).toHaveBeenCalledWith({
      guestId: 'g1',
      role: 'contributor',
    });
    expect(document.body.textContent).toContain(
      `${EMAIL} : rôle « Contributeur ».`,
    );
  });
});
