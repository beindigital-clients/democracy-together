// @vitest-environment happy-dom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import fr from '@/messages/fr.json';

// SIGNED IN, NOT RETYPED (QA INT-017).
//
// The donation form already filled in the account's address; the contact
// form and the event registration made a signed-in member type their name
// and address again. They now pre-fill both from the account (once, without
// overwriting what is typed), and the fields stay editable.

afterEach(cleanup);

const state = vi.hoisted(() => ({
  me: null as null | { _id: string; name: string | null; email: string },
}));

vi.mock('convex/react', () => ({
  useAction: () => vi.fn(),
  useQuery: () => state.me,
}));

vi.mock('@/lib/recaptcha', () => ({
  useRecaptcha: () => async () => 'jeton',
}));

const { EventRegisterForm } =
  await import('@/components/events/event-register-form');
const { ReminderForm } = await import('@/components/events/reminder-form');
const { default: ContactPage } =
  await import('@/app/[locale]/(site)/contact/page');

beforeEach(() => {
  state.me = { _id: 'u1', name: 'Awa Diop', email: 'awa@exemple.test' };
});

function inFrench(ui: React.ReactNode) {
  return render(
    <NextIntlClientProvider locale="fr" messages={fr}>
      {ui}
    </NextIntlClientProvider>,
  );
}

const valueOf = (label: string) =>
  screen.getByLabelText<HTMLInputElement>(label).value;

describe('Pré-remplissage pour un membre connecté', () => {
  it('inscription à un événement : nom et e-mail du compte, modifiables', () => {
    inFrench(
      <EventRegisterForm eventSlug="webinaire" eventTitle="Webinaire" />,
    );
    expect(valueOf(fr.eventRegister.name)).toBe('Awa Diop');
    expect(valueOf(fr.eventRegister.email)).toBe('awa@exemple.test');

    fireEvent.change(screen.getByLabelText(fr.eventRegister.email), {
      target: { value: 'autre@exemple.test' },
    });
    expect(valueOf(fr.eventRegister.email)).toBe('autre@exemple.test');
  });

  it('rappel d’événement : e-mail du compte', () => {
    inFrench(<ReminderForm eventSlug="webinaire" />);
    expect(valueOf(fr.reminder.email)).toBe('awa@exemple.test');
  });

  it('contact : nom et e-mail du compte', () => {
    inFrench(<ContactPage />);
    expect(valueOf(fr.contact.name)).toBe('Awa Diop');
    expect(valueOf(fr.contact.email)).toBe('awa@exemple.test');
  });

  it('visiteur sans compte : champs vides', () => {
    state.me = null;
    inFrench(
      <EventRegisterForm eventSlug="webinaire" eventTitle="Webinaire" />,
    );
    expect(valueOf(fr.eventRegister.name)).toBe('');
    expect(valueOf(fr.eventRegister.email)).toBe('');
  });
});
