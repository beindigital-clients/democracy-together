// @vitest-environment happy-dom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { getFunctionName } from 'convex/server';
import fr from '@/messages/fr.json';

// QA 09/12, INT-014: the publications queue still offered editors
// "Envoyer au comité de lecture", the entry door to the F-43 peer review that
// left the interface with KOHOP (D-13). While `LEGACY_PEER_REVIEW_UI` is false
// the button is gone, and the staff list it needed is not even requested.

const queried: string[] = [];

vi.mock('convex/react', () => ({
  useMutation: () => vi.fn(),
  usePaginatedQuery: () => ({
    results: [
      {
        _id: 'p1',
        title: 'Un dépôt',
        abstract: 'Résumé du dépôt.',
        authorEmail: 'auteur@example.test',
        type: 'article',
        theme: 'crises',
        region: 'europe',
        year: 2026,
        access: 'public',
        status: 'pending',
      },
    ],
    status: 'Exhausted',
    loadMore: () => {},
  }),
  useQuery: (ref: unknown, args: unknown) => {
    if (args === 'skip') return undefined;
    const name = getFunctionName(ref as never);
    queried.push(name);
    if (name === 'users:current') return { _id: 'u1', role: 'editeur' };
    if (name === 'peerReview:listStaffUsers') {
      return [{ _id: 'u2', name: 'Relectrice', email: 'r@example.test' }];
    }
    if (name === 'peerReview:reviewStagesFor') return [];
    return undefined;
  },
}));

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));
vi.mock('@/components/admin/action-feedback', () => ({
  useActionFeedback: () => () => {},
  useFailureFeedback: () => () => {},
}));
vi.mock('@/components/admin/ai-verdict', () => ({
  AiVerdictPanel: () => null,
}));

afterEach(() => {
  cleanup();
  queried.length = 0;
});

describe('Admin publications — legacy peer review entry (INT-014)', () => {
  it('offers no "send to the reading committee" button to an editor', async () => {
    const { default: AdminPublications } =
      await import('@/app/[locale]/(app)/admin/publications/page');
    render(
      <NextIntlClientProvider locale="fr" messages={fr}>
        <AdminPublications />
      </NextIntlClientProvider>,
    );
    expect(screen.getByText('Un dépôt')).toBeTruthy();
    expect(
      screen.queryByRole('button', { name: fr.admin.revOpenFromQueue }),
    ).toBeNull();
    expect(queried).not.toContain('peerReview:listStaffUsers');
  });
});
