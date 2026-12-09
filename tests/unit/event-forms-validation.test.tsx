// @vitest-environment happy-dom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import fr from '@/messages/fr.json';

// EVENT FORMS SPEAK THE SITE'S LANGUAGE (QA INT-008).
//
// "Confirmer mon inscription" and "M'envoyer un rappel" relied on the
// browser's validation bubble: "Please fill out this field." in the
// browser's language on a French page, gone after a second, and no field
// marked invalid. Like the contact, newsletter and donation forms, they now
// validate themselves (`noValidate`) and put a localized message under the
// faulty field, which is marked invalid and receives focus.

afterEach(cleanup);

const calls = vi.hoisted(() => ({ action: vi.fn() }));

vi.mock('convex/react', () => ({
  useAction: () => calls.action,
  useQuery: () => null,
}));

vi.mock('@/lib/recaptcha', () => ({
  useRecaptcha: () => async () => 'jeton',
}));

const { EventRegisterForm } =
  await import('@/components/events/event-register-form');
const { ReminderForm } = await import('@/components/events/reminder-form');

beforeEach(() => calls.action.mockReset());

function inFrench(ui: React.ReactNode) {
  return render(
    <NextIntlClientProvider locale="fr" messages={fr}>
      {ui}
    </NextIntlClientProvider>,
  );
}

function errorOf(field: HTMLElement): string[] {
  return (field.getAttribute('aria-describedby') ?? '')
    .split(' ')
    .map((id) => document.getElementById(id)?.textContent ?? '');
}

describe('Inscription à un événement — validation localisée', () => {
  it('désactive la bulle native et signale chaque champ fautif', () => {
    const { container } = inFrench(
      <EventRegisterForm eventSlug="webinaire" eventTitle="Webinaire" />,
    );
    const form = container.querySelector('form')!;
    expect(form.noValidate).toBe(true);

    fireEvent.click(
      screen.getByRole('button', { name: fr.eventRegister.submit }),
    );

    const name = screen.getByLabelText(fr.eventRegister.name);
    const email = screen.getByLabelText(fr.eventRegister.email);
    expect(name.getAttribute('aria-invalid')).toBe('true');
    expect(errorOf(name)).toContain(fr.eventRegister.errorName);
    expect(email.getAttribute('aria-invalid')).toBe('true');
    expect(errorOf(email)).toContain(fr.eventRegister.errorInvalid);
    expect(document.activeElement).toBe(name);
    expect(calls.action).not.toHaveBeenCalled();
  });
});

describe('Rappel d’événement — validation localisée', () => {
  it('désactive la bulle native et signale l’adresse invalide', () => {
    const { container } = inFrench(<ReminderForm eventSlug="webinaire" />);
    expect(container.querySelector('form')!.noValidate).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: fr.reminder.submit }));

    const email = screen.getByLabelText(fr.reminder.email);
    expect(email.getAttribute('aria-invalid')).toBe('true');
    expect(errorOf(email)).toContain(fr.reminder.errorInvalid);
    expect(document.activeElement).toBe(email);
    expect(calls.action).not.toHaveBeenCalled();
  });
});
