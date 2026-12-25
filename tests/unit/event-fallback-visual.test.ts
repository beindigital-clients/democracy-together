import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { eventFallbackVisual, getEventsLabels } from '@/lib/events-content';
import { routing } from '@/i18n/routing';

// VIS-012 (QA 09/12): an online webinar with no image of its own showed the
// Louvre, a "PARIS · 2026" pin and "Lieu de la conférence : Paris, siège du
// réseau" — a venue for an event that has none. An online event now gets a
// neutral panel (no photo), its format as the pin and a caption that names
// no place. In-person and hybrid events keep the venue picture.

describe('Événement — image de repli (VIS-012)', () => {
  for (const loc of routing.locales) {
    it(`${loc} : un événement en ligne ne montre ni Paris ni un lieu`, () => {
      const L = getEventsLabels(loc);
      const v = eventFallbackVisual('en-ligne', L);
      // No photo: any photo names a place. A neutral panel instead.
      expect(v.src).toBeNull();
      if (v.src !== null) return;
      expect(v.pin).toBe(L.formats['en-ligne']);
      expect(v.caption).not.toBe(L.detail.visualCap);
      expect(`${v.pin} ${v.caption}`).not.toMatch(/Paris|París|باريس/);
    });

    it(`${loc} : un événement en présentiel garde l’image du lieu`, () => {
      const L = getEventsLabels(loc);
      for (const format of ['presentiel', 'hybride'] as const) {
        // Only the photo: the page captions it for the event's own place
        // (`eventVisualCopy`), so no pin or caption is computed here.
        expect(eventFallbackVisual(format, L)).toEqual({
          src: '/library/paris.jpg',
        });
      }
    });
  }

  it('la page d’un événement passe par cette image de repli', () => {
    const page = readFileSync(
      join(process.cwd(), 'src/app/[locale]/(site)/evenements/[slug]/page.tsx'),
      'utf8',
    );
    expect(page).toContain('eventFallbackVisual(event.format');
    expect(page).not.toContain('src="/library/paris.jpg"');
  });
});
