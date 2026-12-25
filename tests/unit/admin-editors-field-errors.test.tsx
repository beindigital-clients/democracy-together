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
import { ConvexError } from 'convex/values';
import type { ReactNode } from 'react';
import fr from '@/messages/fr.json';

afterEach(cleanup);

// INT-105 (pre-launch QA, 09/12): the back-office editors showed the server's
// refusal in a banner or a toast, tied to no field — "Un texte dépasse la
// longueur autorisée." without saying which one, "Date ou heure invalide"
// after a round trip, "Titre invalide." after an empty submission — and no
// field was marked `aria-invalid`. What can be checked is now checked BEFORE
// sending, and a server refusal code lands under the field it concerns.

const convex = vi.hoisted(() => ({
  mutation: vi.fn((_args?: unknown): Promise<unknown> =>
    Promise.resolve('id1'),
  ),
}));

vi.mock('convex/react', () => ({
  useQuery: (_ref: unknown, args: unknown) =>
    args === 'skip' ? undefined : [],
  useMutation: () => convex.mutation,
  useAction: () => convex.mutation,
  usePaginatedQuery: () => ({
    results: [],
    status: 'Exhausted',
    loadMore: () => {},
  }),
}));

const { ActionFeedbackProvider } =
  await import('@/components/admin/action-feedback');
const { default: AdminContentEvents } =
  await import('@/app/[locale]/(app)/admin/contenus/evenements/page');
const { default: AdminContentThemes } =
  await import('@/app/[locale]/(app)/admin/contenus/thematiques/page');
const { default: AdminToolbox } =
  await import('@/app/[locale]/(app)/admin/boite-a-outils/page');
const { default: AdminProjectCalls } =
  await import('@/app/[locale]/(app)/admin/projets/appels/page');

beforeEach(() => {
  convex.mutation.mockReset();
  convex.mutation.mockResolvedValue('id1');
});

function afficher(page: ReactNode) {
  render(
    <NextIntlClientProvider locale="fr" messages={fr}>
      <ActionFeedbackProvider>{page}</ActionFeedbackProvider>
    </NextIntlClientProvider>,
  );
}

// The message that describes a control, through `aria-describedby`.
function description(control: HTMLElement): string {
  return (control.getAttribute('aria-describedby') ?? '')
    .split(' ')
    .map((id) => document.getElementById(id)?.textContent ?? '')
    .join(' ');
}

function expectFieldError(control: HTMLElement, message: string) {
  expect(control.getAttribute('aria-invalid')).toBe('true');
  expect(description(control)).toContain(message);
}

async function submit(button: string) {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: button }));
  });
}

function type(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

describe('Éditeur d’événement (INT-105)', () => {
  function ouvrir() {
    afficher(<AdminContentEvents />);
    fireEvent.click(screen.getByRole('button', { name: 'Nouvel événement' }));
    type('Adresse (slug)', 'qa-webinaire');
  }

  it('titre et lieu vides : erreurs sous les champs, rien n’est envoyé, focus sur le titre', async () => {
    ouvrir();
    await submit('Enregistrer');
    expect(convex.mutation).not.toHaveBeenCalled();
    const title = screen.getByLabelText('Titre');
    expectFieldError(title, fr.admin.feedbackErr_TITLE_REQUIRED);
    expectFieldError(
      screen.getByLabelText('Lieu affiché'),
      fr.admin.feedbackErr_PLACE_REQUIRED,
    );
    expect(document.activeElement).toBe(title);
  });

  it('fin = début : erreur sous l’heure de fin, avant tout envoi', async () => {
    ouvrir();
    type('Titre', 'QA-Webinaire');
    type('Lieu affiché', 'En ligne');
    type('Date de début', '2027-01-15');
    type('Heure de début (facultative)', '14:00');
    type('Heure de fin (facultative)', '14:00');
    await submit('Enregistrer');
    expect(convex.mutation).not.toHaveBeenCalled();
    expectFieldError(
      screen.getByLabelText('Heure de fin (facultative)'),
      fr.contentAdmin.ev_endBeforeStart,
    );
  });

  it('un code de refus du serveur va sous son champ (adresse déjà prise)', async () => {
    convex.mutation.mockRejectedValue(
      new Error('[CONVEX M(contenus/events:save)] Uncaught Error: SLUG_TAKEN'),
    );
    ouvrir();
    type('Titre', 'QA-Webinaire');
    type('Lieu affiché', 'En ligne');
    type('Date de début', '2027-01-15');
    await submit('Enregistrer');
    expect(convex.mutation).toHaveBeenCalled();
    expectFieldError(
      screen.getByLabelText('Adresse (slug)'),
      fr.admin.feedbackErr_SLUG_TAKEN,
    );
  });
});

describe('Éditeur de thématique (INT-105)', () => {
  it('une question trop longue est signalée sous « Questions ouvertes », avant l’envoi', async () => {
    afficher(<AdminContentThemes />);
    fireEvent.click(
      screen.getByRole('button', { name: 'Nouvelle thématique' }),
    );
    type('Adresse (slug)', 'qa-theme');
    type('Titre', 'QA-Thématique');
    type('Questions ouvertes', 'Q'.repeat(401));
    await submit('Enregistrer');
    expect(convex.mutation).not.toHaveBeenCalled();
    const questions = screen.getByLabelText('Questions ouvertes');
    expect(questions.getAttribute('aria-invalid')).toBe('true');
    expect(description(questions)).toContain('400');
    expect(document.activeElement).toBe(questions);
  });
});

describe('Boîte à outils (INT-105)', () => {
  it('ressource vide : titre et présentation marqués, rien n’est envoyé', async () => {
    afficher(<AdminToolbox />);
    fireEvent.click(screen.getByRole('button', { name: 'Nouvelle ressource' }));
    await submit('Enregistrer');
    expect(convex.mutation).not.toHaveBeenCalled();
    const title = screen.getByLabelText('Titre');
    expect(title.getAttribute('aria-invalid')).toBe('true');
    expect(description(title)).toContain('4');
    expect(
      screen.getByLabelText('Présentation').getAttribute('aria-invalid'),
    ).toBe('true');
    expect(document.activeElement).toBe(title);
  });

  it('un refus du serveur sur l’adresse va sous le champ adresse', async () => {
    convex.mutation.mockRejectedValue(new ConvexError('INVALID_URL'));
    afficher(<AdminToolbox />);
    fireEvent.click(screen.getByRole('button', { name: 'Nouvelle ressource' }));
    type('Titre', 'Guide de la concertation');
    type('Présentation', 'Un guide pratique pour concerter.');
    type('Adresse (lien, vidéo, replay)', 'ftp://exemple');
    await submit('Enregistrer');
    expectFieldError(
      screen.getByLabelText('Adresse (lien, vidéo, replay)'),
      fr.errors.programme_INVALID_URL,
    );
  });
});

describe('Appels à projets (INT-105)', () => {
  it('appel vide : titre et présentation marqués, rien n’est envoyé', async () => {
    afficher(<AdminProjectCalls />);
    fireEvent.click(screen.getByRole('button', { name: 'Nouvel appel' }));
    await submit('Enregistrer l’appel');
    expect(convex.mutation).not.toHaveBeenCalled();
    const title = screen.getByLabelText('Titre de l’appel');
    expect(title.getAttribute('aria-invalid')).toBe('true');
    expect(
      screen
        .getByLabelText('Présentation de l’appel')
        .getAttribute('aria-invalid'),
    ).toBe('true');
    expect(document.activeElement).toBe(title);
  });
});
