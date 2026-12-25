// @vitest-environment happy-dom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import fr from '@/messages/fr.json';

afterEach(cleanup);

// Newsletter back office, FON-103 (pre-launch QA, 09/12): the fields of a
// translated version were named "Langue de la version — anglais" (subject)
// and "anglais" (message). They are now "Objet (anglais)" and
// "Message (anglais)".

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

describe('Newsletter — version traduite, noms des champs (FON-103)', () => {
  it('l’objet et le message d’une version portent leur propre nom', () => {
    afficher(3);
    fireEvent.click(
      screen.getByRole('button', { name: 'Ajouter une version traduite' }),
    );
    // The first language other than the reference (fr) is English.
    expect(
      screen.getByRole('textbox', { name: 'Objet (anglais)' }),
    ).toBeTruthy();
    expect(
      screen.getByRole('textbox', { name: 'Message (anglais)' }),
    ).toBeTruthy();
  });
});
