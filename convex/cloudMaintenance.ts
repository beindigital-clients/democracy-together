import { v } from 'convex/values';
import { internal } from './_generated/api';
import { internalMutation } from './_generated/server';

// CLOUD SPACE — HOUSEKEEPING. Expired verification codes and ended sessions
// serve no purpose once past their end (the guard already refuses them), so an
// hourly job deletes them. The journal is NOT touched here or anywhere: it is
// the record, and nothing deletes it.

const BATCH = 200;

export const purgeExpired = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const now = Date.now();
    const codes = await ctx.db
      .query('cloudCodes')
      .withIndex('by_expiresAt', (q) => q.lt('expiresAt', now))
      .take(BATCH);
    for (const c of codes) await ctx.db.delete(c._id);
    const sessions = await ctx.db
      .query('cloudSessions')
      .withIndex('by_expiresAt', (q) => q.lt('expiresAt', now))
      .take(BATCH);
    for (const s of sessions) await ctx.db.delete(s._id);
    const tickets = await ctx.db
      .query('cloudTickets')
      .withIndex('by_expiresAt', (q) => q.lt('expiresAt', now))
      .take(BATCH);
    for (const t of tickets) await ctx.db.delete(t._id);
    // A full batch means there may be more: continue in a fresh transaction.
    if (
      codes.length === BATCH ||
      sessions.length === BATCH ||
      tickets.length === BATCH
    ) {
      await ctx.scheduler.runAfter(
        0,
        internal.cloudMaintenance.purgeExpired,
        {},
      );
    }
    return null;
  },
});
