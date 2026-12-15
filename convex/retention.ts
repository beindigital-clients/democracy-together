import { v } from 'convex/values';
import { internalMutation } from './_generated/server';
import type { MutationCtx } from './_generated/server';
import { internal } from './_generated/api';
import { COUNTER, bumpCounter } from './lib/counters';
import {
  DAY_MS,
  ORPHAN_REGISTRATION_DAYS,
  PURGE_BATCH,
  retentionDaysFromEnv,
} from './lib/retention';

// RETENTION OF PERSONAL DATA (RGPD).
//
// Contact messages, event registrations and the anti-abuse counters kept data
// with no end date. Each purge below is a daily cron (convex/crons.ts), OFF
// until its duration is set on the deployment (convex/lib/retention.ts).
// A run reads a page, deletes what is past its term and, when the page was
// full, schedules itself for the next one: no run reads the whole table.

const result = v.object({ deleted: v.number() });
const args = { cursor: v.optional(v.union(v.string(), v.null())) };

async function next(
  ctx: MutationCtx,
  fn:
    | typeof internal.retention.purgeContactMessages
    | typeof internal.retention.purgeEventRegistrations
    | typeof internal.retention.purgeRateLimits,
  page: { isDone: boolean; continueCursor: string },
) {
  if (!page.isDone) {
    await ctx.scheduler.runAfter(0, fn, { cursor: page.continueCursor });
  }
}

/**
 * Handled contact messages, `CONTACT_RETENTION_DAYS` after they were handled.
 * A message written before `handledAt` existed counts from its reception. A
 * message nobody has handled is never deleted: it still waits for an answer.
 */
export const purgeContactMessages = internalMutation({
  args,
  returns: result,
  handler: async (ctx, { cursor }) => {
    const days = retentionDaysFromEnv('CONTACT_RETENTION_DAYS');
    if (days === null) return { deleted: 0 };
    const cutoff = Date.now() - days * DAY_MS;
    const page = await ctx.db
      .query('contactMessages')
      .withIndex('by_handled', (q) => q.eq('handled', true))
      .paginate({ numItems: PURGE_BATCH, cursor: cursor ?? null });
    let deleted = 0;
    for (const m of page.page) {
      if ((m.handledAt ?? m.createdAt) < cutoff) {
        await ctx.db.delete(m._id);
        deleted++;
      }
    }
    await next(ctx, internal.retention.purgeContactMessages, page);
    return { deleted };
  },
});

/**
 * Event registrations, `EVENT_REGISTRATION_RETENTION_DAYS` after the event
 * ended. When the event no longer exists, ORPHAN_REGISTRATION_DAYS after the
 * registration itself.
 */
export const purgeEventRegistrations = internalMutation({
  args,
  returns: result,
  handler: async (ctx, { cursor }) => {
    const days = retentionDaysFromEnv('EVENT_REGISTRATION_RETENTION_DAYS');
    if (days === null) return { deleted: 0 };
    const now = Date.now();
    const page = await ctx.db
      .query('eventRegistrations')
      .paginate({ numItems: PURGE_BATCH, cursor: cursor ?? null });
    const endsAtBySlug = new Map<string, number | null>();
    let deleted = 0;
    for (const r of page.page) {
      if (!endsAtBySlug.has(r.eventSlug)) {
        const event = await ctx.db
          .query('contentEvents')
          .withIndex('by_slug', (q) => q.eq('slug', r.eventSlug))
          // `first`, not `unique`: a throw here would end the nightly chain.
          .first();
        endsAtBySlug.set(r.eventSlug, event ? event.endsAt : null);
      }
      const endsAt = endsAtBySlug.get(r.eventSlug) ?? null;
      const expired =
        endsAt !== null
          ? endsAt + days * DAY_MS < now
          : r.createdAt + ORPHAN_REGISTRATION_DAYS * DAY_MS < now;
      if (expired) {
        await ctx.db.delete(r._id);
        deleted++;
      }
    }
    // The impact dashboard reads a denormalized counter: keep it in step.
    await bumpCounter(ctx, COUNTER.EVENT_REGISTRATIONS, -deleted);
    await next(ctx, internal.retention.purgeEventRegistrations, page);
    return { deleted };
  },
});

/**
 * Anti-abuse counters (`rateLimits`), `RATE_LIMIT_RETENTION_DAYS` after their
 * window started. Their keys carry an address block, and a counter has no use
 * once its window is over.
 */
export const purgeRateLimits = internalMutation({
  args,
  returns: result,
  handler: async (ctx, { cursor }) => {
    const days = retentionDaysFromEnv('RATE_LIMIT_RETENTION_DAYS');
    if (days === null) return { deleted: 0 };
    const cutoff = Date.now() - days * DAY_MS;
    const page = await ctx.db
      .query('rateLimits')
      .paginate({ numItems: PURGE_BATCH, cursor: cursor ?? null });
    let deleted = 0;
    for (const row of page.page) {
      if (row.windowStart < cutoff) {
        await ctx.db.delete(row._id);
        deleted++;
      }
    }
    await next(ctx, internal.retention.purgeRateLimits, page);
    return { deleted };
  },
});
