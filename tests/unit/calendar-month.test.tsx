// @vitest-environment happy-dom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { codedAgenda, type AgendaEvent } from '@/lib/contenus/agenda';
import { getEventsLabels } from '@/lib/events-content';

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

const { CalendarEventPill, CalendarMonthList } =
  await import('@/components/events/calendar-month');

// MONTHLY CALENDAR READABLE ON MOBILE (QA VIS-002). Below `sm`, the 7-column
// grid gave ~50 px cells and pills cut down to "W… / WE…": small screens now
// get the month's events as a list. On desktop, the pill no longer repeats
// the month the grid already shows, and gives the start time instead.

const L = getEventsLabels('fr');

function event(over: Partial<AgendaEvent>): AgendaEvent {
  const base = codedAgenda('fr', 0)[0];
  return { ...base, ...over };
}

const webinar = event({
  slug: 'webinaire-test',
  type: 'webinaire',
  title: 'Webinaire de test',
  place: 'En ligne',
  y: 2026,
  mo: 12,
  d: 20,
  startDate: '2026-12-20',
  startTime: '18:00',
});
const workshop = event({
  slug: 'atelier-test',
  type: 'atelier',
  title: 'Atelier de Dakar',
  place: 'Dakar',
  y: 2026,
  mo: 12,
  d: 3,
  startDate: '2026-12-03',
  startTime: null,
});

describe('Calendrier — pastille de la grille', () => {
  it('donne le type et l’heure, sans répéter le mois', () => {
    render(<CalendarEventPill event={webinar} L={L} />);
    const link = screen.getByRole('link');
    expect(link.getAttribute('href')).toBe('/evenements/webinaire-test');
    expect(link.textContent).toContain('Webinaire de test');
    expect(link.textContent).toContain('Webinaire · 18:00');
    expect(link.textContent?.toLowerCase()).not.toContain('déc');
  });

  it('sans heure, ne donne que le type', () => {
    render(<CalendarEventPill event={workshop} L={L} />);
    expect(screen.getByRole('link').textContent).toBe(
      `Atelier de Dakar${L.types.atelier}`,
    );
  });
});

describe('Calendrier — liste du mois (petits écrans)', () => {
  it('liste les événements du mois par date, lisibles en entier', () => {
    render(
      <CalendarMonthList
        events={[webinar, workshop]}
        L={L}
        loc="fr"
        label="Décembre 2026"
      />,
    );
    const list = screen.getByRole('list', { name: 'Décembre 2026' });
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    // Sorted by day: the 3rd before the 20th.
    expect(items[0].textContent).toContain('Atelier de Dakar');
    expect(items[0].textContent).toContain('3');
    expect(items[0].textContent).toContain(`${L.types.atelier} · Dakar`);
    expect(items[1].textContent).toContain('Webinaire de test');
    expect(items[1].textContent).toContain('Webinaire · 18:00 · En ligne');
    expect(within(items[1]).getByRole('link').getAttribute('href')).toBe(
      '/evenements/webinaire-test',
    );
    // The weekday is spelled out, in the page's language.
    expect(items[1].textContent?.toLowerCase()).toContain('dim');
  });

  it('ne rend rien quand le mois est vide', () => {
    const { container } = render(
      <CalendarMonthList events={[]} L={L} loc="fr" label="Janvier 2027" />,
    );
    expect(container.querySelector('ul')).toBeNull();
  });
});
