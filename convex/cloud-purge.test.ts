// @vitest-environment edge-runtime
import { describe, it, expect, afterEach, vi } from 'vitest';
import { convexTest } from 'convex-test';
import schema from './schema';
import { internal } from './_generated/api';

// CLOUD SPACE — HOUSEKEEPING (convex/cloudMaintenance.ts).
//
// Expired codes and ended sessions are deleted by an hourly job. The journal
// is never touched: it is the record, and it outlives everything else.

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
afterEach(async () => {
  vi.useFakeTimers();
  try {
    for (const drain of drains.splice(0)) await drain();
  } finally {
    vi.useRealTimers();
  }
});

describe('purgeExpired', () => {
  it('deletes expired codes and ended sessions, keeps live ones and the journal', async () => {
    const t = newConvexTest();
    const now = Date.now();
    await t.run(async (ctx) => {
      const admin = await ctx.db.insert('users', {
        email: 'admin@example.test',
        role: 'admin',
      });
      const guestId = await ctx.db.insert('cloudGuests', {
        email: 'g@example.test',
        role: 'reader',
        addedBy: admin,
        addedAt: now,
      });
      const code = (email: string, expiresAt: number) =>
        ctx.db.insert('cloudCodes', {
          email,
          salt: 's',
          codeHash: 'h',
          expiresAt,
          attempts: 0,
          createdAt: now,
        });
      await code('old@example.test', now - 1000);
      await code('live@example.test', now + 60_000);
      const session = (hash: string, expiresAt: number) =>
        ctx.db.insert('cloudSessions', {
          guestId,
          tokenHash: hash,
          createdAt: now,
          expiresAt,
        });
      await session('old', now - 1000);
      await session('live', now + 60_000);
      await ctx.db.insert('cloudJournal', {
        at: now - 10 * 24 * 3600 * 1000,
        action: 'sign_in',
        actorEmail: 'g@example.test',
        targetKind: 'guest',
      });
    });

    await t.mutation(internal.cloudMaintenance.purgeExpired, {});

    const codes = await t.run((ctx) => ctx.db.query('cloudCodes').collect());
    expect(codes.map((c) => c.email)).toEqual(['live@example.test']);
    const sessions = await t.run((ctx) =>
      ctx.db.query('cloudSessions').collect(),
    );
    expect(sessions.map((s) => s.tokenHash)).toEqual(['live']);
    expect(
      await t.run((ctx) => ctx.db.query('cloudJournal').collect()),
    ).toHaveLength(1);
  });
});
