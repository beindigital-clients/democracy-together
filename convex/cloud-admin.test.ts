// @vitest-environment edge-runtime
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { convexTest } from 'convex-test';
import schema from './schema';
import { api } from './_generated/api';
import type { Id } from './_generated/dataModel';

// CLOUD SPACE — THE GUEST LIST (convex/cloudAdmin.ts).
//
// Only a site administrator keeps the list. A guest has no site account, so no
// rank of the site can reach these functions from the cloud side; and no
// other site rank (moderator, editor…) may touch the list either.

const modules = import.meta.glob([
  './**/*.ts',
  './**/*.js',
  '!./**/*.test.ts',
  '!./**/*.d.ts',
  '!./auth.ts',
  '!./auth.config.ts',
  '!./http.ts',
]);

const drains: (() => Promise<void>)[] = [];
function newConvexTest() {
  const t = convexTest(schema, modules);
  drains.push(() => t.finishAllScheduledFunctions(vi.runAllTimers));
  return t;
}
beforeEach(() => {
  vi.stubEnv('AUTH_DEV_OTP', 'true');
});
afterEach(async () => {
  vi.unstubAllEnvs();
  vi.useFakeTimers();
  try {
    for (const drain of drains.splice(0)) await drain();
  } finally {
    vi.useRealTimers();
  }
});

type T = ReturnType<typeof newConvexTest>;

async function seed(t: T) {
  const ids = {} as Record<'admin' | 'moderateur' | 'membre', Id<'users'>>;
  for (const role of ['admin', 'moderateur', 'membre'] as const) {
    ids[role] = await t.run((ctx) =>
      ctx.db.insert('users', { email: `${role}@example.test`, role }),
    );
  }
  const as = (role: keyof typeof ids) =>
    t.withIdentity({ subject: `${ids[role]}|s` });
  return { ids, as };
}

async function signIn(t: T, email: string): Promise<string> {
  await t.mutation(api.cloudAccess.requestCode, { email });
  const row = (
    await t.run((ctx) =>
      ctx.db
        .query('devOtpCodes')
        .withIndex('by_email', (q) => q.eq('email', email))
        .collect(),
    )
  ).at(-1)!;
  const { token } = await t.action(api.cloudAccess.verifyCode, {
    email,
    code: row.code,
  });
  return token;
}

describe('who may keep the list', () => {
  it('lets an administrator list, add, change and remove', async () => {
    const t = newConvexTest();
    const { as } = await seed(t);
    const admin = as('admin');
    const id = await admin.mutation(api.cloudAdmin.addGuest, {
      email: 'new@example.test',
      role: 'reader',
    });
    expect(await admin.query(api.cloudAdmin.listGuests, {})).toMatchObject([
      { email: 'new@example.test', role: 'reader' },
    ]);
    await admin.mutation(api.cloudAdmin.setGuestRole, {
      guestId: id,
      role: 'contributor',
    });
    await admin.mutation(api.cloudAdmin.removeGuest, { guestId: id });
    const [row] = await admin.query(api.cloudAdmin.listGuests, {});
    expect(row.removedAt).toBeTypeOf('number');
  });

  it.each(['anonymous', 'membre', 'moderateur'] as const)(
    'refuses %s on every function',
    async (who) => {
      const t = newConvexTest();
      const { as, ids } = await seed(t);
      const caller = who === 'anonymous' ? t : as(who);
      const guestId = await t.run((ctx) =>
        ctx.db.insert('cloudGuests', {
          email: 'g@example.test',
          role: 'reader',
          addedBy: ids.admin,
          addedAt: Date.now(),
        }),
      );
      await expect(caller.query(api.cloudAdmin.listGuests, {})).rejects.toThrow(
        /Accès refusé|Non authentifié/,
      );
      await expect(
        caller.mutation(api.cloudAdmin.addGuest, {
          email: 'x@example.test',
          role: 'manager',
        }),
      ).rejects.toThrow(/Accès refusé|Non authentifié/);
      await expect(
        caller.mutation(api.cloudAdmin.setGuestRole, {
          guestId,
          role: 'manager',
        }),
      ).rejects.toThrow(/Accès refusé|Non authentifié/);
      await expect(
        caller.mutation(api.cloudAdmin.removeGuest, { guestId }),
      ).rejects.toThrow(/Accès refusé|Non authentifié/);
      await expect(
        caller.query(api.cloudAdmin.listJournal, {}),
      ).rejects.toThrow(/Accès refusé|Non authentifié/);
    },
  );

  it('does not let a guest manager reach the list', async () => {
    const t = newConvexTest();
    const { ids } = await seed(t);
    await t.run((ctx) =>
      ctx.db.insert('cloudGuests', {
        email: 'boss@example.test',
        role: 'manager',
        addedBy: ids.admin,
        addedAt: Date.now(),
      }),
    );
    await signIn(t, 'boss@example.test');
    // A cloud session is not an identity of the site: the list stays closed.
    await expect(t.query(api.cloudAdmin.listGuests, {})).rejects.toThrow();
  });
});

describe('adding', () => {
  it('normalizes the address and records who added it', async () => {
    const t = newConvexTest();
    const { as, ids } = await seed(t);
    await as('admin').mutation(api.cloudAdmin.addGuest, {
      email: '  New@Example.TEST ',
      role: 'contributor',
    });
    const rows = await t.run((ctx) => ctx.db.query('cloudGuests').collect());
    expect(rows).toMatchObject([
      { email: 'new@example.test', role: 'contributor', addedBy: ids.admin },
    ]);
  });

  it('refuses a malformed address and a duplicate', async () => {
    const t = newConvexTest();
    const { as } = await seed(t);
    const admin = as('admin');
    await expect(
      admin.mutation(api.cloudAdmin.addGuest, {
        email: 'nope',
        role: 'reader',
      }),
    ).rejects.toThrow(/INVALID_EMAIL/);
    await admin.mutation(api.cloudAdmin.addGuest, {
      email: 'dup@example.test',
      role: 'reader',
    });
    await expect(
      admin.mutation(api.cloudAdmin.addGuest, {
        email: 'DUP@example.test',
        role: 'manager',
      }),
    ).rejects.toThrow(/ALREADY_GUEST/);
  });

  it('reopens a removed guest instead of making a second row', async () => {
    const t = newConvexTest();
    const { as } = await seed(t);
    const admin = as('admin');
    const first = await admin.mutation(api.cloudAdmin.addGuest, {
      email: 'back@example.test',
      role: 'reader',
    });
    await admin.mutation(api.cloudAdmin.removeGuest, { guestId: first });
    const again = await admin.mutation(api.cloudAdmin.addGuest, {
      email: 'back@example.test',
      role: 'contributor',
    });
    expect(again).toBe(first);
    const rows = await t.run((ctx) => ctx.db.query('cloudGuests').collect());
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ role: 'contributor' });
    expect(rows[0].removedAt).toBeUndefined();
  });
});

describe('removing', () => {
  it('ends every session of the guest at once and keeps their journal lines', async () => {
    const t = newConvexTest();
    const { as } = await seed(t);
    const admin = as('admin');
    const id = await admin.mutation(api.cloudAdmin.addGuest, {
      email: 'out@example.test',
      role: 'reader',
    });
    const token = await signIn(t, 'out@example.test');
    expect(await t.query(api.cloudAccess.me, { token })).not.toBeNull();

    await admin.mutation(api.cloudAdmin.removeGuest, { guestId: id });
    expect(await t.query(api.cloudAccess.me, { token })).toBeNull();
    const sessions = await t.run((ctx) =>
      ctx.db.query('cloudSessions').collect(),
    );
    expect(sessions).toEqual([]);

    const journal = await admin.query(api.cloudAdmin.listJournal, {});
    expect(
      journal.filter((l) => l.actorEmail === 'out@example.test').length,
    ).toBeGreaterThan(0);
  });

  it('clears every session even when the guest has more than one batch of them', async () => {
    const t = newConvexTest();
    const { as } = await seed(t);
    const admin = as('admin');
    const id = await admin.mutation(api.cloudAdmin.addGuest, {
      email: 'many@example.test',
      role: 'reader',
    });
    await t.run(async (ctx) => {
      for (let i = 0; i < 150; i++) {
        await ctx.db.insert('cloudSessions', {
          guestId: id,
          tokenHash: `h${i}`,
          createdAt: Date.now(),
          expiresAt: Date.now() + 60_000,
        });
      }
    });
    await admin.mutation(api.cloudAdmin.removeGuest, { guestId: id });
    expect(
      await t.run((ctx) => ctx.db.query('cloudSessions').collect()),
    ).toEqual([]);
  });

  it('burns a pending code so the removed address cannot come back with it', async () => {
    const t = newConvexTest();
    const { as } = await seed(t);
    const admin = as('admin');
    const id = await admin.mutation(api.cloudAdmin.addGuest, {
      email: 'out@example.test',
      role: 'reader',
    });
    await t.mutation(api.cloudAccess.requestCode, {
      email: 'out@example.test',
    });
    await admin.mutation(api.cloudAdmin.removeGuest, { guestId: id });
    expect(await t.run((ctx) => ctx.db.query('cloudCodes').collect())).toEqual(
      [],
    );
  });
});

describe('the journal of the list', () => {
  it('records who added, re-roled and removed, and the administrator is the actor', async () => {
    const t = newConvexTest();
    const { as, ids } = await seed(t);
    const admin = as('admin');
    const id = await admin.mutation(api.cloudAdmin.addGuest, {
      email: 'g@example.test',
      role: 'reader',
    });
    await admin.mutation(api.cloudAdmin.setGuestRole, {
      guestId: id,
      role: 'manager',
    });
    await admin.mutation(api.cloudAdmin.removeGuest, { guestId: id });
    const lines = await admin.query(api.cloudAdmin.listJournal, {});
    // Newest first.
    expect(lines.map((l) => l.action)).toEqual([
      'guest_removed',
      'guest_role_changed',
      'guest_added',
    ]);
    expect(lines.every((l) => l.actorUserId === ids.admin)).toBe(true);
    expect(lines.every((l) => l.targetLabel === 'g@example.test')).toBe(true);
  });

  it('filters by address and is bounded', async () => {
    const t = newConvexTest();
    const { as } = await seed(t);
    const admin = as('admin');
    await admin.mutation(api.cloudAdmin.addGuest, {
      email: 'a@example.test',
      role: 'reader',
    });
    await signIn(t, 'a@example.test');
    const mine = await admin.query(api.cloudAdmin.listJournal, {
      email: 'a@example.test',
    });
    expect(mine.length).toBeGreaterThan(0);
    expect(mine.every((l) => l.actorEmail === 'a@example.test')).toBe(true);
    const few = await admin.query(api.cloudAdmin.listJournal, { limit: 1 });
    expect(few).toHaveLength(1);
  });
});
