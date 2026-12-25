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
import fr from '@/messages/fr.json';

// CSV FORMULA INJECTION IN THE BACK-OFFICE EXPORTS (QA SEC-002).
//
// The finances export and the activity-log export carried their own copy
// of the CSV escaping, without the formula neutralization of `src/lib/csv.ts`.
// A payer name or an actor name starting with `=` came out as is: a
// spreadsheet opening the file executes it. These tests read the file the
// administrator actually downloads.

afterEach(cleanup);

type Mutation = (...args: unknown[]) => Promise<unknown>;

const convex = vi.hoisted(() => {
  const mutation: Mutation = () => Promise.resolve(null);
  return {
    queries: new Map<string, unknown>(),
    page: { results: [] as unknown[], status: 'Exhausted' as const },
    mutation,
  };
});

vi.mock('convex/react', async () => {
  const { getFunctionName } = await import('convex/server');
  return {
    useQuery: (ref: unknown, args: unknown) =>
      args === 'skip'
        ? undefined
        : convex.queries.get(getFunctionName(ref as never)),
    useMutation: () => convex.mutation,
    useAction: () => convex.mutation,
    usePaginatedQuery: () => ({ ...convex.page, loadMore: () => {} }),
  };
});

const { default: AdminJournal } =
  await import('@/app/[locale]/(app)/admin/journal/page');
const { AdminFinances } = await import('@/components/payments/admin-finances');

const PAYLOAD = '=HYPERLINK("https://evil.test";"clic")';

let downloaded: Blob[] = [];

beforeEach(() => {
  downloaded = [];
  convex.queries.clear();
  convex.queries.set('users:current', { _id: 'u1', role: 'admin' });
  convex.page = { results: [], status: 'Exhausted' };
  vi.spyOn(URL, 'createObjectURL').mockImplementation((b) => {
    downloaded.push(b as Blob);
    return 'blob:test';
  });
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

function withIntl(node: React.ReactNode) {
  return (
    <NextIntlClientProvider locale="fr" messages={fr}>
      {node}
    </NextIntlClientProvider>
  );
}

async function downloadedText(): Promise<string> {
  await waitFor(() => expect(downloaded).toHaveLength(1));
  return downloaded[0].text();
}

describe('Export CSV du journal — formules neutralisées', () => {
  it("préfixe d'une apostrophe un acteur qui commence par =", async () => {
    convex.page = {
      results: [
        {
          _id: 'a1',
          createdAt: Date.UTC(2026, 11, 1),
          action: 'publication.submitted',
          actorId: 'u2',
          actorName: PAYLOAD,
          actorEmail: 'x@democracytogether.test',
          targetId: 'p1',
        },
      ],
      status: 'Exhausted',
    };
    render(withIntl(<AdminJournal />));
    fireEvent.click(screen.getByRole('button', { name: 'Exporter CSV' }));
    const csv = await downloadedText();
    expect(csv).toContain(`"'=HYPERLINK(""https://evil.test"";""clic"")"`);
    expect(csv).not.toMatch(/(^|,)"?=HYPERLINK/m);
  });
});

describe('Export CSV des finances — formules neutralisées', () => {
  it("préfixe d'une apostrophe un payeur qui commence par =", async () => {
    convex.mutation = () =>
      Promise.resolve({
        truncated: false,
        rows: [
          {
            paidAt: Date.UTC(2026, 10, 2),
            kind: 'donation',
            recurring: false,
            amountMinor: 1000,
            currency: 'EUR',
            status: 'succeeded',
            provider: 'stripe',
            providerPaymentId: 'pi_1',
            receiptNumber: null,
            name: PAYLOAD,
            email: '+33@democracytogether.test',
            refundedAt: null,
            refundReason: null,
          },
        ],
      });
    render(withIntl(<AdminFinances />));
    fireEvent.click(screen.getByRole('button', { name: 'Exporter en CSV' }));
    const csv = await downloadedText();
    expect(csv).toContain(`"'=HYPERLINK(""https://evil.test"";""clic"")"`);
    expect(csv).toContain(",'+33@democracytogether.test,");
    expect(csv).not.toMatch(/(^|,)"?=HYPERLINK/m);
  });
});
