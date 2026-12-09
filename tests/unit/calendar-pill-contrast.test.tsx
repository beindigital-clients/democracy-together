// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { codedAgenda } from '@/lib/contenus/agenda';
import { getEventsLabels } from '@/lib/events-content';
import { THEMES, color, contrast, layered, textToken } from './_tokens';

afterEach(cleanup);

vi.mock('@/i18n/navigation', () => ({
  Link: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: ReactNode;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const { CalendarEventPill } =
  await import('@/components/events/calendar-month');

// INT-022 (QA 09/12): in the dark theme, the "Webinaire · 18:00" line of a
// month-grid pill was `text-muted` on `bg-accent-tint`: #8b8e96 on #2a3240,
// 3.93:1 for 11 px text. Every text of the pill must hold 4.5:1 on the tint
// laid over the grid's surface, in both themes and both universes.

describe('Calendrier — contraste des pastilles (INT-022)', () => {
  it('chaque texte de la pastille tient 4,5:1 sur sa teinte', () => {
    const event = { ...codedAgenda('fr', 0)[0], startTime: '18:00' };
    render(<CalendarEventPill event={event} L={getEventsLabels('fr')} />);
    const link = screen.getByRole('link');
    const texts = [link, ...link.querySelectorAll('span')]
      .map((el) => textToken(el.className))
      .filter((t): t is string => t !== null);
    expect(texts.length).toBeGreaterThan(1);
    for (const [name, theme] of Object.entries(THEMES)) {
      const pill = layered(theme, 'accent-tint', 'surface');
      for (const token of texts) {
        expect(
          contrast(color(theme, token), pill),
          `${token} / ${name}`,
        ).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});
