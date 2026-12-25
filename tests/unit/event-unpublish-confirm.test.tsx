// @vitest-environment happy-dom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import {
  render,
  screen,
  fireEvent,
  cleanup,
  act,
  within,
} from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import fr from '@/messages/fr.json';

afterEach(cleanup);

// INT-104 (pre-launch QA, 09/12): "Dépublier" on an event with registrants
// sent it back to draft at once, with no confirmation, and its public page
// answered 404 for the people registered. Unpublishing now goes through a
// ConfirmDialog that says how many people are registered, then announces
// the result.

const convex = vi.hoisted(() => ({
  queries: new Map<string, unknown>(),
  mutation: vi.fn((_args?: unknown) => Promise.resolve(null)),
}));

vi.mock('convex/react', async () => {
  const { getFunctionName } = await import('convex/server');
  return {
    useQuery: (ref: unknown, args: unknown) =>
      args === 'skip'
        ? undefined
        : convex.queries.get(getFunctionName(ref as never)),
    useMutation: () => convex.mutation,
  };
});

const { default: AdminContentEvents } =
  await import('@/app/[locale]/(app)/admin/contenus/evenements/page');
const { ActionFeedbackProvider } =
  await import('@/components/admin/action-feedback');

const TITLE = 'QA-Webinaire local';

beforeEach(() => {
  convex.mutation.mockClear();
  convex.queries.clear();
  convex.queries.set('contenus/events:adminList', [
    {
      _id: 'e1',
      slug: 'qa-webinaire',
      title: TITLE,
      type: 'webinaire',
      status: 'published',
      startDate: '2027-01-15',
      startsAt: Date.UTC(2027, 0, 15, 13),
      endsAt: Date.UTC(2027, 0, 15, 14),
      featured: false,
      missing: [],
      updatedAt: 0,
    },
  ]);
  convex.queries.set('contenus/events:registrationCount', 2);
});

function afficher() {
  render(
    <NextIntlClientProvider locale="fr" messages={fr}>
      <ActionFeedbackProvider>
        <AdminContentEvents />
      </ActionFeedbackProvider>
    </NextIntlClientProvider>,
  );
}

describe('Dépublier un événement (INT-104)', () => {
  it('demande confirmation en donnant le nombre d’inscrits, sans rien changer', () => {
    afficher();
    fireEvent.click(screen.getByRole('button', { name: 'Dépublier' }));
    expect(convex.mutation).not.toHaveBeenCalled();
    const dialog = screen.getByRole('dialog', {
      name: `Dépublier « ${TITLE} » ?`,
    });
    expect(dialog.textContent).toContain('2 personnes sont inscrites');
  });

  it('confirmer repasse l’événement en brouillon et l’annonce', async () => {
    afficher();
    fireEvent.click(screen.getByRole('button', { name: 'Dépublier' }));
    const dialog = screen.getByRole('dialog');
    await act(async () => {
      fireEvent.click(
        within(dialog).getByRole('button', { name: 'Dépublier' }),
      );
    });
    expect(convex.mutation).toHaveBeenCalledWith({ id: 'e1', status: 'draft' });
    expect(document.body.textContent).toContain(
      `« ${TITLE} » repassé en brouillon.`,
    );
  });
});
