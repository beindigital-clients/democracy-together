// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { describe, it, expect } from 'vitest';
import { convexTest, type TestConvex } from 'convex-test';
import schema from './schema';
import { api } from './_generated/api';

// INT-104 (pre-launch QA, 09/12): unpublishing an event that has registrants
// happened at once, with no confirmation — and its public page then answers
// 404 for the people registered. The back office now asks first, and names
// how many people are registered: this query gives it that number.

const modules = import.meta.glob([
  './**/*.ts',
  './**/*.js',
  '!./**/*.test.ts',
  '!./**/*.d.ts',
  '!./auth.ts',
  '!./auth.config.ts',
  '!./http.ts',
]);

type Role = 'membre' | 'moderateur' | 'editeur';

async function withRole(t: TestConvex<typeof schema>, role: Role) {
  const id = await t.run((ctx) =>
    ctx.db.insert('users', { role, email: `${role}@test.org` }),
  );
  return t.withIdentity({ subject: `${id}|s` });
}

const inDays = (n: number) =>
  new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

function eventInput() {
  return {
    slug: 'webinaire-inscrits',
    type: 'webinaire' as const,
    region: 'en-ligne' as const,
    format: 'en-ligne' as const,
    theme: 'participation',
    langs: ['fr' as const],
    title: { fr: 'Webinaire avec inscrits' },
    summary: { fr: 'Un chapô.' },
    place: { fr: 'En ligne' },
    startDate: inDays(5),
    startTime: '14:00',
    endTime: '15:30',
    timezone: 'Europe/Paris',
    featured: false,
  };
}

describe('Événements — nombre d’inscrits avant de dépublier (INT-104)', () => {
  it('compte les inscrits de l’événement, et eux seuls', async () => {
    const t = convexTest(schema, modules);
    const editor = await withRole(t, 'editeur');
    const id = await editor.mutation(api.contenus.events.save, eventInput());
    expect(
      await editor.query(api.contenus.events.registrationCount, { id }),
    ).toBe(0);

    await t.run(async (ctx) => {
      for (const email of ['a@test.org', 'b@test.org']) {
        await ctx.db.insert('eventRegistrations', {
          eventSlug: 'webinaire-inscrits',
          name: email,
          email,
          createdAt: Date.now(),
        });
      }
      await ctx.db.insert('eventRegistrations', {
        eventSlug: 'autre-evenement',
        name: 'c',
        email: 'c@test.org',
        createdAt: Date.now(),
      });
    });
    expect(
      await editor.query(api.contenus.events.registrationCount, { id }),
    ).toBe(2);
  });

  it('est réservé au rang éditeur', async () => {
    const t = convexTest(schema, modules);
    const editor = await withRole(t, 'editeur');
    const id = await editor.mutation(api.contenus.events.save, eventInput());
    for (const role of ['membre', 'moderateur'] as const) {
      const as = await withRole(t, role);
      await expect(
        as.query(api.contenus.events.registrationCount, { id }),
      ).rejects.toThrow(/Accès refusé/);
    }
  });
});
