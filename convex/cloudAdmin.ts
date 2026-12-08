import { ConvexError, v } from 'convex/values';
import { mutation, query } from './_generated/server';
import type { MutationCtx } from './_generated/server';
import type { Doc, Id } from './_generated/dataModel';
import { requireNetworkRole } from './lib/rbac';
import { CLOUD_LIMITS, parseCloudEmail } from './lib/cloud';
import { cloudRole } from './lib/tables/cloud';
import { recordCloud } from './lib/cloudJournal';

// CLOUD SPACE — THE GUEST LIST AND THE FULL JOURNAL (GLOSSARY.md).
//
// Site administrators only. A guest — manager included — never reaches these
// functions: a cloud session is not an identity of the site, and the guard here
// reads the site's own session. Every change is a journal line whose actor is
// the administrator.

async function admin(ctx: Parameters<typeof requireNetworkRole>[0]) {
  return await requireNetworkRole(ctx, 'admin');
}

export const listGuests = query({
  args: {},
  handler: async (ctx) => {
    await admin(ctx);
    const rows = await ctx.db.query('cloudGuests').take(CLOUD_LIMITS.maxGuests);
    return rows
      .map((g) => ({
        _id: g._id,
        email: g.email,
        role: g.role,
        addedAt: g.addedAt,
        removedAt: g.removedAt,
        lastSignInAt: g.lastSignInAt,
      }))
      .sort((a, b) => a.email.localeCompare(b.email));
  },
});

export const addGuest = mutation({
  args: { email: v.string(), role: cloudRole },
  returns: v.id('cloudGuests'),
  handler: async (ctx, { email, role }): Promise<Id<'cloudGuests'>> => {
    const user = await admin(ctx);
    const address = parseCloudEmail(email);
    if (!address) throw new ConvexError('INVALID_EMAIL');
    const existing = await ctx.db
      .query('cloudGuests')
      .withIndex('by_email', (q) => q.eq('email', address))
      .unique();
    if (existing && existing.removedAt === undefined) {
      throw new ConvexError('ALREADY_GUEST');
    }
    // Same address again: the row is reopened, so the journal lines already
    // written for it keep pointing at one and the same guest.
    let guestId: Id<'cloudGuests'>;
    if (existing) {
      guestId = existing._id;
      await ctx.db.patch(guestId, {
        role,
        removedAt: undefined,
        addedBy: user._id,
        addedAt: Date.now(),
      });
    } else {
      guestId = await ctx.db.insert('cloudGuests', {
        email: address,
        role,
        addedBy: user._id,
        addedAt: Date.now(),
      });
    }
    await recordCloud(ctx, {
      action: 'guest_added',
      actorUserId: user._id,
      targetKind: 'guest',
      targetId: guestId,
      targetLabel: address,
      detail: role,
    });
    return guestId;
  },
});

export const setGuestRole = mutation({
  args: { guestId: v.id('cloudGuests'), role: cloudRole },
  returns: v.null(),
  handler: async (ctx, { guestId, role }) => {
    const user = await admin(ctx);
    const guest = await ctx.db.get(guestId);
    if (!guest || guest.removedAt !== undefined) {
      throw new ConvexError('NOT_FOUND');
    }
    if (guest.role === role) return null;
    await ctx.db.patch(guestId, { role });
    await recordCloud(ctx, {
      action: 'guest_role_changed',
      actorUserId: user._id,
      targetKind: 'guest',
      targetId: guestId,
      targetLabel: guest.email,
      detail: `${guest.role} → ${role}`,
    });
    return null;
  },
});

// Ends every session of the guest by DELETING the rows: the journal keeps the
// record, and a deleted session is gone for the guard and for any ticket tied
// to it. Deleting (not flagging) keeps each pass reading fresh rows, so a guest
// with more than one batch of sessions is fully cleared.
async function revokeSessions(ctx: MutationCtx, guest: Doc<'cloudGuests'>) {
  for (let i = 0; i < 20; i++) {
    const batch = await ctx.db
      .query('cloudSessions')
      .withIndex('by_guest', (q) => q.eq('guestId', guest._id))
      .take(100);
    for (const s of batch) await ctx.db.delete(s._id);
    if (batch.length < 100) break;
  }
}

export const removeGuest = mutation({
  args: { guestId: v.id('cloudGuests') },
  returns: v.null(),
  handler: async (ctx, { guestId }) => {
    const user = await admin(ctx);
    const guest = await ctx.db.get(guestId);
    if (!guest || guest.removedAt !== undefined) {
      throw new ConvexError('NOT_FOUND');
    }
    await ctx.db.patch(guestId, { removedAt: Date.now() });
    await revokeSessions(ctx, guest);
    // A code asked before the removal must not outlive it.
    const codes = await ctx.db
      .query('cloudCodes')
      .withIndex('by_email', (q) => q.eq('email', guest.email))
      .take(5);
    for (const c of codes) await ctx.db.delete(c._id);
    await recordCloud(ctx, {
      action: 'guest_removed',
      actorUserId: user._id,
      targetKind: 'guest',
      targetId: guestId,
      targetLabel: guest.email,
    });
    return null;
  },
});

const JOURNAL_MAX = 500;

// The full journal, newest first. Bounded: the page asks for more explicitly.
export const listJournal = query({
  args: {
    email: v.optional(v.string()),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, { email, limit }) => {
    await admin(ctx);
    const n = Math.max(1, Math.min(limit ?? 100, JOURNAL_MAX));
    const address = email ? parseCloudEmail(email) : null;
    const q = address
      ? ctx.db
          .query('cloudJournal')
          .withIndex('by_actor_email_and_at', (x) =>
            x.eq('actorEmail', address),
          )
      : ctx.db.query('cloudJournal').withIndex('by_at');
    return await q.order('desc').take(n);
  },
});
