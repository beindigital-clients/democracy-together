// @vitest-environment happy-dom
import { describe, it, expect, afterEach, vi } from 'vitest';
import {
  render,
  screen,
  cleanup,
  fireEvent,
  waitFor,
} from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import fr from '@/messages/fr.json';

afterEach(cleanup);

// QA FON-102 — the pair's shared goals follow the stated rule (10 to 2,000
// characters) in the form too: a too short text is refused with the rule,
// before any call to the server.
const update = vi.fn(async () => null);

vi.mock('convex/react', () => ({
  useQuery: () => ({
    _id: 'pair1',
    viewer: 'mentore',
    status: 'active',
    mentorName: 'Awa',
    menteeName: 'Karim',
    counterpartEmail: null,
    score: 50,
    scoreReasons: [],
    goals: null,
    sessions: [],
    milestones: [],
    mentorAccepted: true,
    menteeAccepted: true,
    mentorReview: null,
    menteeReview: null,
  }),
  useMutation: () => update,
}));

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
  usePathname: () => '/espace-membre/mentorat/pair1',
  useRouter: () => ({ push: () => {}, replace: () => {} }),
}));

const { PairDetail } = await import('@/components/mentoring/pair-detail');

function renderPair() {
  render(
    <NextIntlClientProvider locale="fr" messages={fr}>
      <PairDetail pairId={'pair1' as never} />
    </NextIntlClientProvider>,
  );
}

describe('Mentorat — objectifs partagés du binôme', () => {
  it('refuse moins de 10 caractères avec la règle, sans appeler le serveur', async () => {
    update.mockClear();
    renderPair();
    const field = screen.getByLabelText(fr.mentorship.goalsLabel);
    fireEvent.change(field, { target: { value: 'court' } });
    fireEvent.submit(field.closest('form')!);
    expect(await screen.findByText(fr.mentorship.errGoals)).toBeTruthy();
    expect(update).not.toHaveBeenCalled();
  });

  it('envoie un objectif valide', async () => {
    update.mockClear();
    renderPair();
    const field = screen.getByLabelText(fr.mentorship.goalsLabel);
    fireEvent.change(field, {
      target: { value: 'Publier une note d’ici juin.' },
    });
    fireEvent.submit(field.closest('form')!);
    await waitFor(() => expect(update).toHaveBeenCalledTimes(1));
  });
});
