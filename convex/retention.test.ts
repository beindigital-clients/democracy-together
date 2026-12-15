// @vitest-environment edge-runtime
import { describe, it, expect, afterEach, vi } from 'vitest';
import { convexTest } from 'convex-test';
import schema from './schema';
import { internal } from './_generated/api';
import { retentionDaysFromEnv } from './lib/retention';
import { COUNTER, bumpCounter, readCounter } from './lib/counters';

// RETENTION OF PERSONAL DATA (RGPD).
//
// Three tables kept data with no end date: contact messages, event
// registrations and the anti-abuse counters. Each purge is OFF until its
// duration is set on the deployment: a deletion cannot be undone, so nothing
// leaves production without someone choosing the duration.

const modules = import.meta.glob([
  './**/*.ts',
  './**/*.js',
  '!./**/*.test.ts',
  '!./**/*.d.ts',
  '!./auth.ts',
  '!./auth.config.ts',
  '!./http.ts',
]);

const DAY = 24 * 60 * 60 * 1000;
const now = () => Date.now();

const VARS = [
  'CONTACT_RETENTION_DAYS',
  'EVENT_REGISTRATION_RETENTION_DAYS',
  'RATE_LIMIT_RETENTION_DAYS',
] as const;

afterEach(() => {
  for (const name of VARS) delete process.env[name];
});

describe('retentionDaysFromEnv', () => {
  it('reads a positive number of days, rounded', () => {
    process.env.CONTACT_RETENTION_DAYS = '365';
    expect(retentionDaysFromEnv('CONTACT_RETENTION_DAYS')).toBe(365);
    process.env.CONTACT_RETENTION_DAYS = '30.4';
    expect(retentionDaysFromEnv('CONTACT_RETENTION_DAYS')).toBe(30);
  });

  it('is null (purge off) when unset, empty, zero, negative or not a number', () => {
    expect(retentionDaysFromEnv('CONTACT_RETENTION_DAYS')).toBeNull();
    for (const bad of ['', '0', '-5', 'abc', 'NaN']) {
      process.env.CONTACT_RETENTION_DAYS = bad;
      expect(retentionDaysFromEnv('CONTACT_RETENTION_DAYS')).toBeNull();
    }
  });
});

describe('purgeContactMessages', () => {
  async function seed(t: ReturnType<typeof convexTest>) {
    const base = { name: 'A', email: 'a@x.org', subject: 's', body: 'b' };
    return await t.run(async (ctx) => ({
      // handled 13 months ago: past the 12-month term
      oldHandled: await ctx.db.insert('contactMessages', {
        ...base,
        handled: true,
        handledAt: now() - 400 * DAY,
        createdAt: now() - 420 * DAY,
      }),
      // handled long ago but written before `handledAt` existed: falls back
      // to the date it was received
      legacyHandled: await ctx.db.insert('contactMessages', {
        ...base,
        handled: true,
        createdAt: now() - 500 * DAY,
      }),
      // received long ago, handled last week: the term runs from the handling
      recentlyHandled: await ctx.db.insert('contactMessages', {
        ...base,
        handled: true,
        handledAt: now() - 7 * DAY,
        createdAt: now() - 500 * DAY,
      }),
      // never handled: nobody has answered yet, so it is never deleted
      oldOpen: await ctx.db.insert('contactMessages', {
        ...base,
        handled: false,
        createdAt: now() - 900 * DAY,
      }),
    }));
  }

  it('does nothing while CONTACT_RETENTION_DAYS is not set', async () => {
    const t = convexTest(schema, modules);
    await seed(t);
    const out = await t.mutation(internal.retention.purgeContactMessages, {});
    expect(out.deleted).toBe(0);
    expect(
      await t.run((c) => c.db.query('contactMessages').collect()),
    ).toHaveLength(4);
  });

  it('deletes handled messages past the term, keeps the rest', async () => {
    process.env.CONTACT_RETENTION_DAYS = '365';
    const t = convexTest(schema, modules);
    const ids = await seed(t);
    const out = await t.mutation(internal.retention.purgeContactMessages, {});
    expect(out.deleted).toBe(2);
    const left = (
      await t.run((c) => c.db.query('contactMessages').collect())
    ).map((m) => m._id);
    expect(left.sort()).toEqual([ids.recentlyHandled, ids.oldOpen].sort());
  });
});

describe('purgeEventRegistrations', () => {
  async function seedEvent(
    t: ReturnType<typeof convexTest>,
    slug: string,
    endsAt: number,
  ) {
    await t.run((ctx) =>
      ctx.db.insert('contentEvents', {
        slug,
        type: 'webinaire',
        region: 'en-ligne',
        format: 'en-ligne',
        theme: 'gouvernance',
        langs: ['fr'],
        title: { fr: slug },
        place: { fr: 'En ligne' },
        startDate: '2027-01-15',
        timezone: 'Europe/Paris',
        startsAt: endsAt - 3600_000,
        endsAt,
        status: 'published',
        updatedAt: 0,
      }),
    );
  }
  async function register(
    t: ReturnType<typeof convexTest>,
    eventSlug: string,
    createdAt: number,
  ) {
    return await t.run((ctx) =>
      ctx.db.insert('eventRegistrations', {
        eventSlug,
        name: 'Inscrit',
        email: `${eventSlug}-${createdAt}@x.org`,
        createdAt,
      }),
    );
  }

  it('does nothing while EVENT_REGISTRATION_RETENTION_DAYS is not set', async () => {
    const t = convexTest(schema, modules);
    await seedEvent(t, 'passe', now() - 400 * DAY);
    await register(t, 'passe', now() - 500 * DAY);
    const out = await t.mutation(
      internal.retention.purgeEventRegistrations,
      {},
    );
    expect(out.deleted).toBe(0);
  });

  it('counts the term from the end of the event, not from the registration', async () => {
    process.env.EVENT_REGISTRATION_RETENTION_DAYS = '90';
    const t = convexTest(schema, modules);
    await seedEvent(t, 'fini-il-y-a-long', now() - 120 * DAY);
    await seedEvent(t, 'fini-recemment', now() - 10 * DAY);
    await seedEvent(t, 'a-venir', now() + 30 * DAY);
    const gone = await register(t, 'fini-il-y-a-long', now() - 200 * DAY);
    // registered long ago, but the event ended 10 days ago: kept
    const keptRecent = await register(t, 'fini-recemment', now() - 300 * DAY);
    const keptFuture = await register(t, 'a-venir', now() - 5 * DAY);

    const out = await t.mutation(
      internal.retention.purgeEventRegistrations,
      {},
    );
    expect(out.deleted).toBe(1);
    const left = (
      await t.run((c) => c.db.query('eventRegistrations').collect())
    ).map((r) => r._id);
    expect(left).not.toContain(gone);
    expect(left).toContain(keptRecent);
    expect(left).toContain(keptFuture);
  });

  it('lowers the registrations counter by the rows it deletes', async () => {
    process.env.EVENT_REGISTRATION_RETENTION_DAYS = '90';
    const t = convexTest(schema, modules);
    await seedEvent(t, 'fini-il-y-a-long', now() - 120 * DAY);
    await seedEvent(t, 'a-venir', now() + 30 * DAY);
    await register(t, 'fini-il-y-a-long', now() - 200 * DAY);
    await register(t, 'fini-il-y-a-long', now() - 190 * DAY);
    await register(t, 'a-venir', now() - 5 * DAY);
    await t.run((ctx) => bumpCounter(ctx, COUNTER.EVENT_REGISTRATIONS, 3));

    await t.mutation(internal.retention.purgeEventRegistrations, {});
    expect(
      await t.run((ctx) => readCounter(ctx, COUNTER.EVENT_REGISTRATIONS)),
    ).toBe(1);
  });

  it('falls back to 12 months after the registration when the event is gone', async () => {
    process.env.EVENT_REGISTRATION_RETENTION_DAYS = '90';
    const t = convexTest(schema, modules);
    const gone = await register(t, 'supprime', now() - 400 * DAY);
    const kept = await register(t, 'supprime', now() - 100 * DAY);
    const out = await t.mutation(
      internal.retention.purgeEventRegistrations,
      {},
    );
    expect(out.deleted).toBe(1);
    const left = (
      await t.run((c) => c.db.query('eventRegistrations').collect())
    ).map((r) => r._id);
    expect(left).not.toContain(gone);
    expect(left).toContain(kept);
  });
});

describe('purgeRateLimits', () => {
  it('does nothing while RATE_LIMIT_RETENTION_DAYS is not set', async () => {
    const t = convexTest(schema, modules);
    await t.run((ctx) =>
      ctx.db.insert('rateLimits', {
        key: 'old',
        count: 1,
        windowStart: now() - 30 * DAY,
      }),
    );
    const out = await t.mutation(internal.retention.purgeRateLimits, {});
    expect(out.deleted).toBe(0);
  });

  it('deletes counters whose window ended long ago, keeps live ones', async () => {
    process.env.RATE_LIMIT_RETENTION_DAYS = '2';
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => {
      await ctx.db.insert('rateLimits', {
        key: 'old',
        count: 1,
        windowStart: now() - 5 * DAY,
      });
      await ctx.db.insert('rateLimits', {
        key: 'live',
        count: 1,
        windowStart: now() - 60_000,
      });
    });
    const out = await t.mutation(internal.retention.purgeRateLimits, {});
    expect(out.deleted).toBe(1);
    const left = await t.run((c) => c.db.query('rateLimits').collect());
    expect(left.map((r) => r.key)).toEqual(['live']);
  });
});

describe('batching', () => {
  it('continues in a fresh transaction when a batch is full', async () => {
    process.env.RATE_LIMIT_RETENTION_DAYS = '1';
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => {
      for (let i = 0; i < 620; i++) {
        await ctx.db.insert('rateLimits', {
          key: `k${i}`,
          count: 1,
          windowStart: now() - 10 * DAY,
        });
      }
    });
    vi.useFakeTimers();
    try {
      await t.mutation(internal.retention.purgeRateLimits, {});
      await t.finishAllScheduledFunctions(vi.runAllTimers);
    } finally {
      vi.useRealTimers();
    }
    expect(await t.run((c) => c.db.query('rateLimits').collect())).toHaveLength(
      0,
    );
  });
});
