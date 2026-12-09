// @vitest-environment happy-dom
import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  render,
  screen,
  cleanup,
  fireEvent,
  within,
  waitFor,
} from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import fr from '@/messages/fr.json';

// QA retest of M-14: "Déposer mon dossier" sent the application at once,
// although a deposited file can no longer be edited. The deposit now goes
// through a confirmation that names the project.

afterEach(cleanup);

const convex = vi.hoisted(() => ({
  queries: new Map<string, unknown>(),
  calls: [] as { fn: string; args: unknown }[],
}));

vi.mock('convex/react', async () => {
  const { getFunctionName } = await import('convex/server');
  return {
    useQuery: (ref: unknown, args: unknown) =>
      args === 'skip'
        ? undefined
        : convex.queries.get(getFunctionName(ref as never)),
    useMutation: (ref: unknown) => async (args: unknown) => {
      convex.calls.push({ fn: getFunctionName(ref as never), args });
      return null;
    },
    useAction: () => async () => null,
  };
});

const { CallApplication } =
  await import('@/components/projects/call-application');

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.now();

function renderDraft() {
  convex.calls.length = 0;
  convex.queries.set('projectCalls:getPublicCall', {
    _id: 'c1',
    slug: 'qa-appel-local',
    title: 'QA-Appel local',
    summary: 'Appel de recette.',
    opensAt: NOW - DAY,
    closesAt: NOW + 30 * DAY,
    timeZone: 'UTC',
    fundAmount: 1000,
    fundCurrency: 'EUR',
    themes: [],
    languages: ['fr'],
    criteria: [{ key: 'k1', label: 'Pertinence', weight: 1 }],
    requiredDocuments: [],
    status: 'published',
  });
  convex.queries.set('users:current', { _id: 'u1', role: 'membre' });
  convex.queries.set('projectCalls:myApplicationForCall', {
    _id: 'a1',
    callId: 'c1',
    status: 'draft',
    title: 'QA-Projet budget participatif',
    summary: 'Projet de test déposé pendant la recette locale.',
    language: 'fr',
    attachments: [],
  });
  render(
    <NextIntlClientProvider locale="fr" messages={fr} timeZone="UTC">
      <CallApplication slug="qa-appel-local" />
    </NextIntlClientProvider>,
  );
}

const submits = () =>
  convex.calls.filter((c) => c.fn === 'projectCalls:submitCallApplication');

describe('Dépôt d’une candidature', () => {
  it('demande une confirmation qui nomme le projet avant de déposer', async () => {
    renderDraft();

    fireEvent.click(
      screen.getByRole('button', { name: 'Déposer mon dossier' }),
    );

    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain('QA-Projet budget participatif');
    expect(submits()).toHaveLength(0);

    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Déposer mon dossier' }),
    );
    await waitFor(() => expect(submits()).toHaveLength(1));
  });

  it('ne dépose rien si l’on annule', async () => {
    renderDraft();

    fireEvent.click(
      screen.getByRole('button', { name: 'Déposer mon dossier' }),
    );
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Annuler' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(submits()).toHaveLength(0);
  });
});
