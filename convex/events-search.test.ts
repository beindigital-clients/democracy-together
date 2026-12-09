// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest';
import { convexTest, type TestConvex } from 'convex-test';
import schema from './schema';
import { api, internal } from './_generated/api';
import { insertTestEvent } from './lib/contenus/fixtures';

// SITE SEARCH FINDS EVENTS (QA INT-002). Events are written by the REAL
// editing mutations: what is checked is that the haystack is maintained on
// write, and that only PUBLISHED events come out.

const modules = import.meta.glob([
  './**/*.ts',
  './**/*.js',
  '!./**/*.test.ts',
  '!./**/*.d.ts',
  '!./auth.ts',
  '!./auth.config.ts',
  '!./http.ts',
]);

type T = TestConvex<typeof schema>;

async function editor(t: T) {
  const id = await t.run((ctx) =>
    ctx.db.insert('users', { role: 'editeur', email: 'editeur@test.org' }),
  );
  return t.withIdentity({ subject: `${id}|s` });
}

function eventInput(overrides: Record<string, unknown> = {}) {
  return {
    slug: 'webinaire-dakar',
    type: 'webinaire' as const,
    region: 'afrique' as const,
    format: 'en-ligne' as const,
    theme: 'participation',
    langs: ['fr' as const, 'en' as const],
    title: {
      fr: 'Webinaire : la démocratie locale',
      en: 'Webinar: local democracy',
    },
    summary: { fr: 'Un chapô.' },
    place: { fr: 'Dakar', en: 'Dakar' },
    startDate: '2027-03-10',
    startTime: '18:00',
    endTime: '19:30',
    timezone: 'Africa/Dakar',
    featured: false,
    ...overrides,
  };
}

async function publish(t: T, overrides: Record<string, unknown> = {}) {
  const as = await editor(t);
  const id = await as.mutation(api.contenus.events.save, eventInput(overrides));
  await as.mutation(api.contenus.events.setStatus, {
    id,
    status: 'published',
  });
  return { as, id };
}

const eventHits = async (t: T, q: string, locale?: 'fr' | 'en') => {
  const r = await t.query(api.search.globalSearch, { q, locale });
  return r.sections.find((s) => s.source === 'events')?.hits ?? [];
};

describe('Recherche du site — événements (INT-002)', () => {
  it('trouve un événement publié par son titre, son lieu, sans accents', async () => {
    const t = convexTest(schema, modules);
    await publish(t);
    for (const q of ['webinaire', 'dakar', 'democratie locale']) {
      const hits = await eventHits(t, q, 'fr');
      expect(hits.map((h) => h.path)).toEqual(['/evenements/webinaire-dakar']);
    }
    const [hit] = await eventHits(t, 'webinaire', 'fr');
    expect(hit.title).toBe('Webinaire : la démocratie locale');
    expect(hit.kind).toBe('webinaire');
    expect(hit.date).toBe('2027-03-10');
    expect(hit.lang).toBe('fr');
  });

  it('rend le titre dans la langue demandée et trouve les mots des autres langues', async () => {
    const t = convexTest(schema, modules);
    await publish(t);
    const [hit] = await eventHits(t, 'webinaire', 'en');
    expect(hit.title).toBe('Webinar: local democracy');
    expect(hit.lang).toBe('en');
    expect(await eventHits(t, 'webinar', 'fr')).toHaveLength(1);
  });

  it('exclut brouillons et événements annulés', async () => {
    const t = convexTest(schema, modules);
    const { as } = await publish(t);
    await as.mutation(
      api.contenus.events.save,
      eventInput({ slug: 'brouillon', title: { fr: 'Brouillon Zanzibar' } }),
    );
    expect(await eventHits(t, 'zanzibar', 'fr')).toEqual([]);
    const { id } = await publish(t, {
      slug: 'annule',
      title: { fr: 'Annulé Zanzibar' },
    });
    expect(await eventHits(t, 'zanzibar', 'fr')).toHaveLength(1);
    await as.mutation(api.contenus.events.setStatus, {
      id,
      status: 'cancelled',
    });
    expect(await eventHits(t, 'zanzibar', 'fr')).toEqual([]);
  });

  it('suit la correction du titre', async () => {
    const t = convexTest(schema, modules);
    const { as, id } = await publish(t);
    await as.mutation(api.contenus.events.save, {
      id,
      ...eventInput({ title: { fr: 'Conférence inaugurale' } }),
    });
    expect(await eventHits(t, 'webinaire', 'fr')).toEqual([]);
    expect(await eventHits(t, 'inaugurale', 'fr')).toHaveLength(1);
  });

  it('se retire quand un filtre de publication est demandé', async () => {
    const t = convexTest(schema, modules);
    await publish(t);
    const r = await t.query(api.search.globalSearch, {
      q: 'webinaire',
      locale: 'fr',
      filters: { type: 'rapport' },
    });
    expect(r.sections.find((s) => s.source === 'events')).toBeUndefined();
  });

  it('pagine la section seule (« voir plus »)', async () => {
    const t = convexTest(schema, modules);
    await publish(t);
    const r = await t.query(api.search.searchBySource, {
      source: 'events',
      q: 'dakar',
      locale: 'fr',
      paginationOpts: { numItems: 10, cursor: null },
    });
    expect(r.page.map((h) => h.path)).toEqual(['/evenements/webinaire-dakar']);
  });

  it('cherche dans le catalogue codé tant que la table est vide', async () => {
    const t = convexTest(schema, modules);
    const paths = (await eventHits(t, 'dakar', 'fr')).map((h) => h.path);
    expect(paths).toEqual(
      expect.arrayContaining([
        '/evenements/atelier-dakar-transparence-budgetaire',
        '/evenements/atelier-dakar-integrite-electorale',
        '/evenements/atelier-dakar-financer-societe-civile',
      ]),
    );
    expect((await eventHits(t, 'inaugurale', 'fr')).map((h) => h.path)).toEqual(
      ['/evenements/conference-inaugurale'],
    );
  });

  it('pagine le catalogue codé au lieu de tout rendre en une page', async () => {
    const t = convexTest(schema, modules);
    const first = await t.query(api.search.searchBySource, {
      source: 'events',
      q: 'dakar',
      locale: 'fr',
      paginationOpts: { numItems: 2, cursor: null },
    });
    expect(first.page).toHaveLength(2);
    expect(first.isDone).toBe(false);

    const second = await t.query(api.search.searchBySource, {
      source: 'events',
      q: 'dakar',
      locale: 'fr',
      paginationOpts: { numItems: 2, cursor: first.continueCursor },
    });
    expect(second.page.length).toBeGreaterThan(0);
    const firstPaths = first.page.map((h) => h.path);
    expect(second.page.some((h) => firstPaths.includes(h.path))).toBe(false);
  });

  it('remplit la botte de foin des événements écrits avant l’index', async () => {
    const t = convexTest(schema, modules);
    await t.run((ctx) =>
      insertTestEvent(ctx, {
        slug: 'ancien',
        title: { fr: 'Webinaire ancien' },
      }),
    );
    expect(await eventHits(t, 'ancien', 'fr')).toEqual([]);
    await t.mutation(internal.searchIndexing.backfill, {
      table: 'contentEvents',
    });
    expect((await eventHits(t, 'ancien', 'fr')).map((h) => h.path)).toEqual([
      '/evenements/ancien',
    ]);
  });
});
