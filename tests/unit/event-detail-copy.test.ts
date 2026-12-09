import { describe, it, expect } from 'vitest';
import { routing } from '@/i18n/routing';
import {
  eventFallbackLead,
  eventVisualCopy,
  getEventsLabels,
} from '@/lib/events-content';

// THE EVENT PAGE NO LONGER CONTRADICTS ITSELF (QA INT-109).
//
// The webinar "Dakar et en ligne" was illustrated by "PARIS · 2026 … Lieu de
// la conférence : Paris" — the caption of the Paris conference, shown on
// every event without a picture. And the fallback standfirst announced
// "inscription à venir" right above an open registration form. The caption
// now names Paris only on the conference's own page, and the fallback
// standfirst never speaks of registration (the form, or its absence, does).

const PARIS = /paris|parís|باريس/i;
const REGISTRATION = /inscri|regist|تسجيل/i;

describe.each(routing.locales)('Fiche événement (%s)', (locale) => {
  const d = getEventsLabels(locale).detail;
  const webinar = { place: 'Dakar et en ligne', y: 2026 };

  it('une rencontre sans image ne se dit pas à Paris', () => {
    const v = eventVisualCopy(d, false, webinar);
    expect(v.pin).toBe('Dakar et en ligne · 2026');
    expect(v.caption).not.toMatch(PARIS);
  });

  it('la conférence de Paris garde sa légende', () => {
    const v = eventVisualCopy(d, true, webinar);
    expect(v.pin).toBe(d.visualPin);
    expect(v.caption).toBe(d.visualCap);
  });

  it('le chapeau de repli ne parle pas d’inscription', () => {
    expect(eventFallbackLead(d, true)).not.toMatch(REGISTRATION);
    expect(eventFallbackLead(d, false)).not.toMatch(REGISTRATION);
  });

  it('une rencontre passée n’annonce pas un programme « à venir »', () => {
    expect(eventFallbackLead(d, false)).not.toBe(eventFallbackLead(d, true));
  });
});
