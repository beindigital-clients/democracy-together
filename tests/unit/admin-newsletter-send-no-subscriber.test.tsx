// @vitest-environment happy-dom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import fr from '@/messages/fr.json';

afterEach(cleanup);

// Newsletter back office, FON-105 (pre-launch QA, 09/12): "Envoyer à
// 0 abonné" stayed enabled with no confirmed subscriber. The button is now
// disabled, and the reason is written.

const convex = vi.hoisted(() => ({
  queries: new Map<string, unknown>(),
  mutation: vi.fn(() => Promise.resolve()),
}));

vi.mock('convex/react', async () => {
  const { getFunctionName } = await import('convex/server');
  return {
    useQuery: (ref: unknown, args: unknown) =>
      args === 'skip'
        ? undefined
        : convex.queries.get(getFunctionName(ref as never)),
    useMutation: () => convex.mutation,
    usePaginatedQuery: () => ({
      results: [],
      status: 'Exhausted',
      loadMore: () => {},
    }),
  };
});

const { default: AdminNewsletter } =
  await import('@/app/[locale]/(app)/admin/newsletter/page');

const campaign = {
  _id: 'c1',
  subject: 'Lettre de décembre',
  body: 'Bonjour à toutes et à tous.',
  locale: 'fr',
  status: 'draft',
  variants: [],
  lastTestAt: null,
  recipientCount: null,
  failedCount: null,
  skippedCount: 0,
  totalCount: 0,
  enqueueDone: false,
};

function afficher(subscribers: number) {
  convex.queries.set('newsletter:subscriberCount', subscribers);
  render(
    <NextIntlClientProvider locale="fr" messages={fr}>
      <AdminNewsletter />
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  convex.queries.clear();
  convex.queries.set('newsletter:listCampaigns', [campaign]);
  convex.queries.set('newsletter:emailStatus', {
    mode: 'configured',
    provider: 'Resend',
    batchSize: 50,
    ratePerMinute: 100,
  });
  convex.queries.set('newsletter:subscriberBreakdown', {
    confirmed: 0,
    pending: 0,
    legacy: 0,
    capped: 1000,
  });
});

describe('Newsletter — envoi sans abonné confirmé (FON-105)', () => {
  it('« Envoyer à 0 abonné » est désactivé, avec la raison écrite', () => {
    afficher(0);
    const send = screen.getByRole<HTMLButtonElement>('button', {
      name: 'Envoyer à 0 abonné',
    });
    expect(send.disabled).toBe(true);
    expect(document.body.textContent).toContain(
      fr.admin.nlSendDisabledNoSubscribers,
    );
  });

  it('avec des abonnés confirmés, l’envoi reste possible', () => {
    afficher(3);
    const send = screen.getByRole<HTMLButtonElement>('button', {
      name: 'Envoyer à 3 abonnés',
    });
    expect(send.disabled).toBe(false);
  });
});
