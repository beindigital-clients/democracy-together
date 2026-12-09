// F-52 Agenda — PURE, testable iCalendar (RFC 5545) generator.
// Produces a VCALENDAR with a single VEVENT: timed (DTSTART/DTEND as UTC
// date-times, `Z` form) when the event has a start time, "all-day"
// (DTSTART/DTEND as VALUE=DATE) otherwise. No Next/Convex dependency: the escaping and
// formatting logic is isolated here so it can be unit
// tested. The `evenements/[slug]/agenda.ics` route handler consumes this
// function with labels localized according to the locale segment.

export type IcsDate = { y: number; mo: number; d: number }; // mo: 1-12

export type IcsEvent = {
  uid: string;
  start: IcsDate;
  // Last day (inclusive) of a multi-day all-day event. Ignored when timed.
  end?: IcsDate;
  // UTC instants (ms). `startsAt` makes the event timed; `endsAt` is only
  // written when the real end time is known.
  startsAt?: number;
  endsAt?: number;
  title: string;
  location?: string;
  description?: string;
  url?: string;
};

// Escaping of iCalendar text values (RFC 5545 §3.3.11):
// backslash, comma and semicolon are prefixed; line breaks
// become the literal sequence "\n". \r\n and \r are treated as \n.
function escapeText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n');
}

// Formats an "all-day" date as YYYYMMDD (zero-padded).
function formatDate({ y, mo, d }: IcsDate): string {
  const yyyy = String(y).padStart(4, '0');
  const mm = String(mo).padStart(2, '0');
  const dd = String(d).padStart(2, '0');
  return `${yyyy}${mm}${dd}`;
}

// DTEND of an all-day event is exclusive: the day after its last day.
// We go through a UTC Date to cleanly handle month ends / leap
// years, without a time-zone shift.
function nextDay({ y, mo, d }: IcsDate): IcsDate {
  const t = new Date(Date.UTC(y, mo - 1, d + 1));
  return { y: t.getUTCFullYear(), mo: t.getUTCMonth() + 1, d: t.getUTCDate() };
}

// UTC date-time in compact format YYYYMMDDTHHMMSSZ (DTSTAMP, timed DTSTART/DTEND).
function formatStamp(now: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}` +
    `T${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}Z`
  );
}

function parseIsoDate(value: string): IcsDate {
  const [y, mo, d] = value.split('-').map(Number);
  return { y, mo, d };
}

/**
 * The timing fields of `IcsEvent` for an agenda event. An event entered
 * without a start time is all-day (possibly over several days); with a start
 * time, it is exported at its UTC instants. Without an end time, no end is
 * invented: `endsAt` would then be the end of the day, not the real end.
 */
export function icsTiming(e: {
  y: number;
  mo: number;
  d: number;
  startDate: string;
  startTime: string | null;
  endDate: string | null;
  endTime: string | null;
  startsAt: number;
  endsAt: number;
}): Pick<IcsEvent, 'start' | 'end' | 'startsAt' | 'endsAt'> {
  const start = { y: e.y, mo: e.mo, d: e.d };
  if (!e.startTime) {
    return e.endDate && e.endDate !== e.startDate
      ? { start, end: parseIsoDate(e.endDate) }
      : { start };
  }
  return e.endTime
    ? { start, startsAt: e.startsAt, endsAt: e.endsAt }
    : { start, startsAt: e.startsAt };
}

/**
 * Builds a valid VCALENDAR string (a single VEVENT) for an event. Lines are joined with CRLF, as the
 * specification requires. `now` is injectable for deterministic tests.
 */
export function eventToIcs(event: IcsEvent, now: Date = new Date()): string {
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Democracy Together//Agenda//FR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${escapeText(event.uid)}`,
    `DTSTAMP:${formatStamp(now)}`,
  ];

  if (event.startsAt !== undefined) {
    lines.push(`DTSTART:${formatStamp(new Date(event.startsAt))}`);
    if (event.endsAt !== undefined)
      lines.push(`DTEND:${formatStamp(new Date(event.endsAt))}`);
  } else {
    lines.push(
      `DTSTART;VALUE=DATE:${formatDate(event.start)}`,
      `DTEND;VALUE=DATE:${formatDate(nextDay(event.end ?? event.start))}`,
    );
  }
  lines.push(`SUMMARY:${escapeText(event.title)}`);

  if (event.location) lines.push(`LOCATION:${escapeText(event.location)}`);
  if (event.description)
    lines.push(`DESCRIPTION:${escapeText(event.description)}`);
  if (event.url) lines.push(`URL:${escapeText(event.url)}`);

  lines.push('END:VEVENT', 'END:VCALENDAR');

  return lines.map(foldLine).join('\r\n');
}

// Content lines SHOULD NOT exceed 75 octets, line break excluded (RFC 5545
// §3.1). A longer line is split with CRLF followed by one space, which a
// reader removes when unfolding. The limit counts UTF-8 OCTETS, not
// characters, and a split never lands inside a multi-octet character: we
// iterate over code points, so an accented letter or an emoji stays whole.
// Continuation lines hold 74 octets of content after their leading space.
const MAX_LINE_OCTETS = 75;
const encoder = new TextEncoder();

function foldLine(line: string): string {
  if (encoder.encode(line).length <= MAX_LINE_OCTETS) return line;
  const parts: string[] = [];
  let current = '';
  let size = 0;
  for (const char of line) {
    const charSize = encoder.encode(char).length;
    const limit = parts.length === 0 ? MAX_LINE_OCTETS : MAX_LINE_OCTETS - 1;
    if (size + charSize > limit) {
      parts.push(current);
      current = '';
      size = 0;
    }
    current += char;
    size += charSize;
  }
  parts.push(current);
  return parts.join('\r\n ');
}
