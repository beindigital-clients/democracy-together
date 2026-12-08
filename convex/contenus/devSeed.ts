import { v } from 'convex/values';
import { internalMutation } from '../_generated/server';
import { insertTestEvent } from '../lib/contenus/fixtures';

// DEV/TEST only (AUTH_DEV_OTP guard) — a published event that is ALWAYS upcoming.
//
// The coded catalog is hard-dated (2026), so a spec that needs an open
// registration form cannot target one of its events: the day the date passes,
// the server closes the event (`EVENT_CLOSED`) and the page drops the form.
// That is the production rule, and it stays. Instead, the spec creates its own
// event, dated relative to the clock (see `insertTestEvent`).
//
// The slug MUST carry the `e2e-` prefix, so that `deleteE2eContent` removes
// the event (and its registrations) at the end of the run.
export const seedUpcomingEvent = internalMutation({
  args: { slug: v.string(), title: v.string() },
  returns: v.union(v.null(), v.id('contentEvents')),
  handler: async (ctx, { slug, title }) => {
    if (process.env.AUTH_DEV_OTP !== 'true') return null;
    if (!slug.startsWith('e2e-')) throw new Error('E2E_SLUG_REQUIRED');
    const existing = await ctx.db
      .query('contentEvents')
      .withIndex('by_slug', (q) => q.eq('slug', slug))
      .unique();
    if (existing) return existing._id;
    return await insertTestEvent(ctx, {
      slug,
      title: { fr: title },
      // A week out: well clear of the day boundary, whatever the run's timezone.
      startsAt: Date.now() + 7 * 86_400_000,
    });
  },
});
