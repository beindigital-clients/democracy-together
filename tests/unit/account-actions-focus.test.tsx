// @vitest-environment happy-dom
import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  render,
  screen,
  fireEvent,
  cleanup,
  act,
} from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import fr from '@/messages/fr.json';

afterEach(cleanup);

// INT-103 (pre-launch QA, 09/12): the back-office account actions. The
// "Motif de la suspension" panel opened without focusing its field, and so
// did the "Retapez l'adresse" step of a deletion: a keyboard user had to hunt
// for the field. After a confirmed suspension, focus fell on <body>.

const convex = vi.hoisted(() => ({
  mutation: vi.fn(() => Promise.resolve()),
}));

vi.mock('convex/react', () => ({
  useMutation: () => convex.mutation,
}));

const { AccountActions } = await import('@/components/admin/account-actions');
const { ActionFeedbackProvider } =
  await import('@/components/admin/action-feedback');

const EMAIL = 'cible@democracytogether.test';

function afficher(suspended = false) {
  return render(
    <NextIntlClientProvider locale="fr" messages={fr}>
      <ActionFeedbackProvider>
        <AccountActions
          self={false}
          row={{
            _id: 'u2' as never,
            email: EMAIL,
            name: null,
            suspended,
            deleting: false,
            twoFactor: false,
          }}
        />
      </ActionFeedbackProvider>
    </NextIntlClientProvider>,
  );
}

describe('Actions sur un compte — focus (INT-103)', () => {
  it('ouvrir la suspension place le focus dans le champ du motif', () => {
    afficher();
    fireEvent.click(screen.getByRole('button', { name: `Suspendre ${EMAIL}` }));
    expect(document.activeElement).toBe(
      screen.getByLabelText('Motif de la suspension (obligatoire)'),
    );
  });

  it('l’étape « Retapez l’adresse » place le focus dans son champ', () => {
    afficher();
    fireEvent.click(screen.getByRole('button', { name: `Supprimer ${EMAIL}` }));
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Continuer' }));
    });
    expect(document.activeElement).toBe(
      screen.getByLabelText(`Retapez l'adresse ${EMAIL} pour confirmer`),
    );
  });

  it('après une suspension confirmée, le focus ne tombe pas sur <body>', async () => {
    afficher();
    fireEvent.click(screen.getByRole('button', { name: `Suspendre ${EMAIL}` }));
    fireEvent.change(
      screen.getByLabelText('Motif de la suspension (obligatoire)'),
      { target: { value: 'Spam répété' } },
    );
    const confirmInPanel = screen.getByRole('button', {
      name: 'Suspendre le compte',
    });
    confirmInPanel.focus();
    fireEvent.click(confirmInPanel);
    const dialog = screen.getByRole('dialog');
    await act(async () => {
      const buttons = dialog.querySelectorAll('button');
      fireEvent.click(buttons[buttons.length - 1]);
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).not.toBe(document.body);
    expect(screen.getByRole('status').textContent).toContain(EMAIL);
  });
});
