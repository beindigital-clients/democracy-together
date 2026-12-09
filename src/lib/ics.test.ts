import { describe, expect, it } from 'vitest';
import { eventToIcs, icsTiming } from './ics';

const FIXED_NOW = new Date(Date.UTC(2026, 0, 2, 9, 30, 0)); // 2026-01-02T09:30:00Z

describe('eventToIcs', () => {
  it('produit une enveloppe VCALENDAR + VEVENT bien formée', () => {
    const ics = eventToIcs(
      {
        uid: 'conference-inaugurale@democracy-together.org',
        start: { y: 2026, mo: 11, d: 14 },
        title: 'Conference inaugurale',
      },
      FIXED_NOW,
    );

    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('VERSION:2.0');
    expect(ics).toContain('PRODID:');
    expect(ics).toContain('BEGIN:VEVENT');
    expect(ics).toContain('END:VEVENT');
    expect(ics).toContain('END:VCALENDAR');
    // Correct order: VEVENT closed before VCALENDAR.
    expect(ics.indexOf('END:VEVENT')).toBeLessThan(
      ics.indexOf('END:VCALENDAR'),
    );
  });

  it('inclut un UID', () => {
    const ics = eventToIcs(
      { uid: 'evt-123', start: { y: 2026, mo: 1, d: 1 }, title: 'Test' },
      FIXED_NOW,
    );
    expect(ics).toContain('UID:evt-123');
  });

  it('formate DTSTART;VALUE=DATE en YYYYMMDD (zéro-paddé)', () => {
    const ics = eventToIcs(
      { uid: 'u', start: { y: 2026, mo: 9, d: 7 }, title: 'Test' },
      FIXED_NOW,
    );
    expect(ics).toContain('DTSTART;VALUE=DATE:20260907');
  });

  it('pose DTEND au lendemain (événement journée entière, fin exclusive)', () => {
    const ics = eventToIcs(
      { uid: 'u', start: { y: 2026, mo: 11, d: 14 }, title: 'Test' },
      FIXED_NOW,
    );
    expect(ics).toContain('DTSTART;VALUE=DATE:20261114');
    expect(ics).toContain('DTEND;VALUE=DATE:20261115');
  });

  it('gère le passage de mois pour DTEND', () => {
    const ics = eventToIcs(
      { uid: 'u', start: { y: 2026, mo: 1, d: 31 }, title: 'Test' },
      FIXED_NOW,
    );
    expect(ics).toContain('DTEND;VALUE=DATE:20260201');
  });

  it('échappe la virgule du SUMMARY en \\,', () => {
    const ics = eventToIcs(
      {
        uid: 'u',
        start: { y: 2026, mo: 1, d: 1 },
        title: 'Atelier de Dakar, transparence',
      },
      FIXED_NOW,
    );
    expect(ics).toContain('SUMMARY:Atelier de Dakar\\, transparence');
  });

  it('échappe point-virgule, backslash et saut de ligne dans DESCRIPTION', () => {
    const ics = eventToIcs(
      {
        uid: 'u',
        start: { y: 2026, mo: 1, d: 1 },
        title: 'T',
        description: 'a; b\\c\nd',
      },
      FIXED_NOW,
    );
    expect(ics).toContain('DESCRIPTION:a\\; b\\\\c\\nd');
  });

  it('inclut LOCATION et URL quand fournis, les omet sinon', () => {
    const withExtras = eventToIcs(
      {
        uid: 'u',
        start: { y: 2026, mo: 1, d: 1 },
        title: 'T',
        location: 'Paris',
        url: 'https://example.org/e',
      },
      FIXED_NOW,
    );
    expect(withExtras).toContain('LOCATION:Paris');
    expect(withExtras).toContain('URL:https://example.org/e');

    const minimal = eventToIcs(
      { uid: 'u', start: { y: 2026, mo: 1, d: 1 }, title: 'T' },
      FIXED_NOW,
    );
    expect(minimal).not.toContain('LOCATION:');
    expect(minimal).not.toContain('URL:');
    expect(minimal).not.toContain('DESCRIPTION:');
  });

  it('produit un DTSTAMP UTC déterministe et joint les lignes par CRLF', () => {
    const ics = eventToIcs(
      { uid: 'u', start: { y: 2026, mo: 1, d: 1 }, title: 'T' },
      FIXED_NOW,
    );
    expect(ics).toContain('DTSTAMP:20260102T093000Z');
    expect(ics).toContain('\r\n');
    expect(ics.split('\r\n')[0]).toBe('BEGIN:VCALENDAR');
  });

  it("n'écrit jamais le terme banni (FR/EN)", () => {
    const ics = eventToIcs(
      {
        uid: 'u',
        start: { y: 2026, mo: 1, d: 1 },
        title: 'Conference',
        description: 'Democracy Together',
      },
      FIXED_NOW,
    ).toLowerCase();
    expect(ics).not.toContain('démocratie libérale');
    expect(ics).not.toContain('democratie liberale');
    expect(ics).not.toContain('liberal democracy');
  });
});

describe('eventToIcs — événement avec heure (FON-003)', () => {
  // 2026-12-20 18:00 Europe/Paris = 17:00Z; ends 19:30 Paris = 18:30Z.
  const startsAt = Date.UTC(2026, 11, 20, 17, 0, 0);
  const endsAt = Date.UTC(2026, 11, 20, 18, 30, 0);

  it('écrit DTSTART/DTEND horodatés en UTC (suffixe Z) quand les instants sont fournis', () => {
    const ics = eventToIcs(
      {
        uid: 'u',
        start: { y: 2026, mo: 12, d: 20 },
        title: 'Webinaire',
        startsAt,
        endsAt,
      },
      FIXED_NOW,
    );
    expect(ics).toContain('DTSTART:20261220T170000Z');
    expect(ics).toContain('DTEND:20261220T183000Z');
    expect(ics).not.toContain('VALUE=DATE');
  });

  it("omet DTEND quand seule l'heure de début est connue", () => {
    const ics = eventToIcs(
      {
        uid: 'u',
        start: { y: 2026, mo: 12, d: 20 },
        title: 'Webinaire',
        startsAt,
      },
      FIXED_NOW,
    );
    expect(ics).toContain('DTSTART:20261220T170000Z');
    expect(ics).not.toContain('DTEND');
  });

  it('couvre plusieurs jours pour un événement journée entière avec date de fin', () => {
    const ics = eventToIcs(
      {
        uid: 'u',
        start: { y: 2026, mo: 12, d: 30 },
        end: { y: 2027, mo: 1, d: 2 },
        title: 'Forum',
      },
      FIXED_NOW,
    );
    expect(ics).toContain('DTSTART;VALUE=DATE:20261230');
    expect(ics).toContain('DTEND;VALUE=DATE:20270103');
  });
});

describe('icsTiming', () => {
  const base = {
    y: 2026,
    mo: 12,
    d: 20,
    startDate: '2026-12-20',
    endDate: null,
    startsAt: Date.UTC(2026, 11, 20, 17, 0, 0),
    endsAt: Date.UTC(2026, 11, 20, 18, 30, 0),
  };

  it('garde la journée entière pour un événement sans heure', () => {
    expect(icsTiming({ ...base, startTime: null, endTime: null })).toEqual({
      start: { y: 2026, mo: 12, d: 20 },
    });
  });

  it("donne la date de fin d'un événement journée entière sur plusieurs jours", () => {
    expect(
      icsTiming({
        ...base,
        endDate: '2026-12-22',
        startTime: null,
        endTime: null,
      }),
    ).toEqual({
      start: { y: 2026, mo: 12, d: 20 },
      end: { y: 2026, mo: 12, d: 22 },
    });
  });

  it('passe les instants UTC pour un événement avec heure de début et de fin', () => {
    expect(
      icsTiming({ ...base, startTime: '18:00', endTime: '19:30' }),
    ).toEqual({
      start: { y: 2026, mo: 12, d: 20 },
      startsAt: base.startsAt,
      endsAt: base.endsAt,
    });
  });

  it("n'invente pas de fin quand l'heure de fin manque", () => {
    expect(icsTiming({ ...base, startTime: '18:00', endTime: null })).toEqual({
      start: { y: 2026, mo: 12, d: 20 },
      startsAt: base.startsAt,
    });
  });
});

describe('eventToIcs — pliage des lignes à 75 octets (FON-004, RFC 5545 §3.1)', () => {
  const unfold = (ics: string) => ics.replace(/\r\n[ \t]/g, '');
  const octets = (line: string) => new TextEncoder().encode(line).length;

  it('plie une DESCRIPTION longue : aucune ligne ne dépasse 75 octets', () => {
    const description =
      'Une conférence internationale réunissant chercheurs, élus et citoyens autour de la régulation des plateformes et du débat public.';
    const ics = eventToIcs(
      { uid: 'u', start: { y: 2026, mo: 1, d: 1 }, title: 'T', description },
      FIXED_NOW,
    );
    for (const line of ics.split('\r\n'))
      expect(octets(line)).toBeLessThanOrEqual(75);
    // Continuation lines start with a single space.
    expect(ics).toMatch(/\r\n [^\r\n]/);
    // Unfolding gives back the escaped value intact (commas escaped as \,).
    expect(unfold(ics)).toContain(
      'DESCRIPTION:Une conférence internationale réunissant chercheurs\\, élus et citoyens autour de la régulation des plateformes et du débat public.',
    );
  });

  it('ne coupe jamais un caractère UTF-8 multi-octets', () => {
    const description = 'é'.repeat(60) + '日本語'.repeat(20) + '🗳️'.repeat(10);
    const ics = eventToIcs(
      { uid: 'u', start: { y: 2026, mo: 1, d: 1 }, title: 'T', description },
      FIXED_NOW,
    );
    for (const line of ics.split('\r\n')) {
      expect(octets(line)).toBeLessThanOrEqual(75);
      // No lone surrogate: each physical line is valid text on its own.
      expect(line).not.toMatch(
        /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/,
      );
    }
    expect(unfold(ics)).toContain(`DESCRIPTION:${description}`);
  });

  it('laisse intactes les lignes courtes', () => {
    const ics = eventToIcs(
      { uid: 'u', start: { y: 2026, mo: 1, d: 1 }, title: 'Court' },
      FIXED_NOW,
    );
    expect(ics).not.toMatch(/\r\n /);
  });
});
