// @vitest-environment happy-dom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import fr from '@/messages/fr.json';

// QA PERF-001: /fr/don jumped on load (mobile CLS 0.394). While the payment
// options loaded, the form was a single "Chargement…" line; the full form
// then replaced it and pushed the "À quoi sert votre don" column down. The
// form now keeps its full structure while loading, inert, so the page has
// its final height from the first paint.

afterEach(cleanup);

const convex = vi.hoisted(() => ({
  queries: new Map<string, unknown>(),
}));

vi.mock('convex/react', async () => {
  const { getFunctionName } = await import('convex/server');
  return {
    useQuery: (ref: unknown) =>
      convex.queries.get(getFunctionName(ref as never)),
    useMutation: () => async () => null,
    useAction: () => async () => ({ redirectUrl: '/' }),
  };
});

const { DonationForm } = await import('@/components/payments/donation-form');

const OPTIONS = {
  currencies: [
    { currency: 'EUR', provider: 'stripe', recurringMode: 'native' },
  ],
  simulated: false,
  bankTransfer: null,
};

function renderForm() {
  return render(
    <NextIntlClientProvider locale="fr" messages={fr} timeZone="UTC">
      <DonationForm />
    </NextIntlClientProvider>,
  );
}

describe('donation form while payment options load (PERF-001)', () => {
  it('already renders the form structure, so nothing below it moves', () => {
    convex.queries.clear();
    renderForm();
    const form = screen.getByRole('form', {
      name: fr.payments.formLabel,
      hidden: true,
    });
    expect(form.querySelector('input[type="email"]')).not.toBeNull();
    expect(form.querySelector('textarea')).not.toBeNull();
    expect(form.querySelector('button[type="submit"]')).not.toBeNull();
  });

  // Any configured provider serves BOTH currencies
  // (convex/lib/payments/config.ts `providerForCurrency`): whenever the
  // form is usable at all, it shows the currency row. The stand-in must
  // reserve it too, or the row pushes everything down on arrival.
  it('reserves the currency row the loaded form will show', () => {
    convex.queries.clear();
    renderForm();
    const form = screen.getByRole('form', {
      name: fr.payments.formLabel,
      hidden: true,
    });
    expect(form.textContent).toContain(fr.payments.currencyLabel);
  });

  it('cannot be used or submitted until the options arrive', () => {
    convex.queries.clear();
    renderForm();
    const form = screen.getByRole('form', {
      name: fr.payments.formLabel,
      hidden: true,
    });
    expect(form.hasAttribute('inert')).toBe(true);
    expect(form.getAttribute('aria-busy')).toBe('true');
    expect(
      (form.querySelector('button[type="submit"]') as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });

  it('becomes usable once the options are loaded', () => {
    convex.queries.clear();
    convex.queries.set('payments/checkout:paymentOptions', OPTIONS);
    renderForm();
    const form = screen.getByRole('form', { name: fr.payments.formLabel });
    expect(form.hasAttribute('inert')).toBe(false);
    expect(form.hasAttribute('aria-busy')).toBe(false);
    expect(
      (form.querySelector('button[type="submit"]') as HTMLButtonElement)
        .disabled,
    ).toBe(false);
  });
});
