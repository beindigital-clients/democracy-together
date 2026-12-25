// @vitest-environment happy-dom
import { StrictMode } from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import fr from '@/messages/fr.json';

// THE UNSUBSCRIBE LINK IS SPENT ONCE (QA FON-006).
//
// The server deletes the subscription on the first call and answers
// `found: false` to any later one. The page called the mutation from an
// unguarded effect: under a double mount (StrictMode, a remount) the first
// call's success was dropped and the second call's "not found" displayed
// "invalid or expired link" to a reader who was in fact unsubscribed.

afterEach(cleanup);

const calls = vi.hoisted(() => ({ unsubscribe: vi.fn() }));

vi.mock('convex/react', () => ({
  useMutation: () => calls.unsubscribe,
}));

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams('token=jeton-secret'),
}));

vi.mock('@/i18n/navigation', () => ({
  Link: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

const { default: UnsubscribePage } =
  await import('@/app/[locale]/(site)/newsletter/desinscription/page');

beforeEach(() => {
  calls.unsubscribe.mockReset();
  // First call deletes the row; every later one finds nothing.
  calls.unsubscribe
    .mockResolvedValueOnce({ ok: true, found: true })
    .mockResolvedValue({ ok: true, found: false });
});

describe('Désinscription de la lettre', () => {
  it('annonce la désinscription même si la page est montée deux fois', async () => {
    render(
      <StrictMode>
        <NextIntlClientProvider locale="fr" messages={fr}>
          <UnsubscribePage />
        </NextIntlClientProvider>
      </StrictMode>,
    );
    expect(await screen.findByText(fr.newsletter.unsubDone)).toBeTruthy();
    expect(screen.queryByText(fr.newsletter.unsubInvalid)).toBeNull();
    expect(calls.unsubscribe).toHaveBeenCalledTimes(1);
  });
});
