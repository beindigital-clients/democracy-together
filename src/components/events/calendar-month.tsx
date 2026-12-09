import { Link } from '@/i18n/navigation';
import { intlLocale } from '@/i18n/locale';
import type { Locale } from '@/i18n/routing';
import type { AgendaEvent } from '@/lib/contenus/agenda';
import type { EventData, getEventsLabels } from '@/lib/events-content';

// MONTHLY CALENDAR — the two renderings of the month's events.
//
// - `CalendarEventPill`: an event in a cell of the 7-column grid (`sm` and
//   up). The grid already says the month: the pill gives the type and the
//   start time instead of repeating "· déc" (QA VIS-002).
// - `CalendarMonthList`: the same events as a list, for small screens. At
//   390 px a grid cell is ~50 px wide and the titles were cut down to
//   "W…"; a list keeps every title readable.

type Labels = ReturnType<typeof getEventsLabels>;

// Side bar colour depends on the type (reuses the accent/muted palette).
const TYPE_BAR: Record<EventData['type'], string> = {
  sommet: 'border-s-accent',
  webinaire: 'border-s-accent-edge',
  atelier: 'border-s-line-strong',
};

/** "Webinaire · 18:00" — the time only when the event has one. */
function typeAndTime(event: AgendaEvent, L: Labels): string {
  const type = L.types[event.type];
  return event.startTime ? `${type} · ${event.startTime}` : type;
}

export function CalendarEventPill({
  event,
  L,
}: {
  event: AgendaEvent;
  L: Labels;
}) {
  return (
    <Link
      href={`/evenements/${event.slug}`}
      title={`${event.title} — ${L.types[event.type]} · ${event.place}`}
      className={`block rounded-[3px] border-s-2 bg-accent-tint px-1.5 py-1 text-[11.5px] leading-tight text-ink transition-colors hover:bg-accent-edge/40 ${TYPE_BAR[event.type]}`}
    >
      <span className="block truncate font-medium">{event.title}</span>
      {/* `ink-soft`: `muted` on the tint was 3.9:1 in dark (QA INT-022). */}
      <span className="block truncate font-mono text-[11px] uppercase tracking-[0.04em] text-ink-soft">
        {typeAndTime(event, L)}
      </span>
    </Link>
  );
}

export function CalendarMonthList({
  events,
  L,
  loc,
  label,
  className = '',
}: {
  events: AgendaEvent[];
  L: Labels;
  loc: Locale;
  label: string;
  className?: string;
}) {
  if (events.length === 0) return null;
  const sorted = [...events].sort(
    (a, b) => a.d - b.d || a.startsAt - b.startsAt,
  );
  // A calendar day, not an instant: formatted in UTC so no zone shifts it.
  const weekday = new Intl.DateTimeFormat(intlLocale(loc), {
    weekday: 'short',
    timeZone: 'UTC',
  });
  return (
    <ul aria-label={label} className={`flex flex-col gap-2 ${className}`}>
      {sorted.map((e) => (
        <li key={e.slug}>
          <Link
            href={`/evenements/${e.slug}`}
            className={`flex items-start gap-3 rounded-md border border-line border-s-2 bg-surface p-3 transition-colors hover:bg-accent-tint ${TYPE_BAR[e.type]}`}
          >
            <span className="flex w-11 shrink-0 flex-col items-center leading-none">
              <span className="font-mono text-[11px] uppercase text-muted">
                {weekday.format(new Date(Date.UTC(e.y, e.mo - 1, e.d)))}
              </span>
              <span className="mt-1 font-display text-xl text-ink">{e.d}</span>
            </span>
            <span className="min-w-0">
              <span className="block font-medium leading-snug text-ink wrap-anywhere">
                {e.title}
              </span>
              <span className="mt-1 block text-[13px] text-muted">
                {e.place
                  ? `${typeAndTime(e, L)} · ${e.place}`
                  : typeAndTime(e, L)}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
