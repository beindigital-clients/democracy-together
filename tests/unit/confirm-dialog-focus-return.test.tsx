// @vitest-environment happy-dom
import { describe, it, expect, afterEach } from 'vitest';
import { useState } from 'react';
import {
  render,
  screen,
  fireEvent,
  cleanup,
  act,
} from '@testing-library/react';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';

afterEach(cleanup);

// INT-103 (pre-launch QA, 09/12): after a confirmed back-office action, focus
// fell on <body>. The dialog gave focus back to its trigger, but the trigger
// was often gone by then: the "Suspendre" button of a reason panel that
// closes on success, the "Retirer" button of a row that leaves the table.
// A keyboard user was sent back to the top of the page.

// A row whose trigger disappears once the action is confirmed, like the
// suspension panel; the row keeps another button ("Réactiver").
function Row({ removeWholeRow = false }: { removeWholeRow?: boolean }) {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(false);
  return (
    <main>
      <h1>Comptes</h1>
      <ul>
        {removeWholeRow && done ? null : (
          <li>
            <div>
              {done ? (
                <button type="button">Réactiver</button>
              ) : (
                <button type="button">Supprimer</button>
              )}
            </div>
            {done ? null : (
              <div>
                <button type="button" onClick={() => setOpen(true)}>
                  Suspendre le compte
                </button>
              </div>
            )}
          </li>
        )}
        <li>
          <button type="button">Autre ligne</button>
        </li>
      </ul>
      <ConfirmDialog
        open={open}
        title="Suspendre cible@test ?"
        confirmLabel="Suspendre"
        cancelLabel="Annuler"
        onConfirm={() => {
          setDone(true);
          setOpen(false);
        }}
        onCancel={() => setOpen(false)}
      />
    </main>
  );
}

describe('ConfirmDialog — focus rendu après une action confirmée (INT-103)', () => {
  it('le déclencheur a disparu : le focus va au bouton le plus proche, pas sur <body>', () => {
    render(<Row />);
    const trigger = screen.getByRole('button', { name: 'Suspendre le compte' });
    trigger.focus();
    fireEvent.click(trigger);
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Suspendre' }));
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Réactiver' }),
    );
  });

  it('la ligne entière a disparu : le focus reste dans la liste', () => {
    render(<Row removeWholeRow />);
    const trigger = screen.getByRole('button', { name: 'Suspendre le compte' });
    trigger.focus();
    fireEvent.click(trigger);
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Suspendre' }));
    });
    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Autre ligne' }),
    );
  });

  it('le déclencheur existe encore : il retrouve le focus (comportement inchangé)', () => {
    render(<Row />);
    const trigger = screen.getByRole('button', { name: 'Suspendre le compte' });
    trigger.focus();
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(document.activeElement).toBe(trigger);
  });
});
