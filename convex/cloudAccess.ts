import { ConvexError, v } from 'convex/values';
import { internal } from './_generated/api';
import {
  action,
  internalAction,
  internalMutation,
  mutation,
  query,
} from './_generated/server';
import {
  CLOUD_LIMITS,
  CLOUD_RATE_LIMITS,
  generateCloudCode,
  generateSessionToken,
  hashCode,
  hashToken,
  parseCloudEmail,
  randomHex,
  timingSafeEqual,
} from './lib/cloud';
import { cloudRole } from './lib/tables/cloud';
import { sendCloudCodeEmail } from './lib/cloudEmails';
import { recordCloud } from './lib/cloudJournal';
import { getCloudCaller } from './lib/cloudSession';
import { enforcePublicFormLimit, enforceRateLimit } from './lib/rateLimit';

// CLOUD SPACE — GETTING IN (GLOSSARY.md: guest, verification code, session).
//
// Two public doors and nothing else:
//   `requestCode`  an address is typed; if it is on the list, a six-digit code
//                  is e-mailed. The answer is the same for every address, so
//                  the door does not tell who is on the list.
//   `verifyCode`   the code is typed; if right, a session opens.
//
// WHY `verifyCode` IS AN ACTION. A wrong code must COST an attempt, and a
// mutation that throws rolls its writes back — the counter would never move.
// The action calls a mutation that records the attempt and RETURNS the verdict,
// then throws on its own.

const INVALID_CODE = 'INVALID_CODE';

// A MUTATION, and the e-mail is SCHEDULED, not awaited: a listed address and a
// stranger both return after the same single transaction. Waiting for the
// e-mail provider here would make a listed address answer measurably slower,
// and that delay alone would tell an attacker who is on the guest list.
export const requestCode = mutation({
  args: { email: v.string() },
  returns: v.object({ ok: v.literal(true) }),
  handler: async (ctx, { email }): Promise<{ ok: true }> => {
    const address = parseCloudEmail(email);
    if (!address) throw new ConvexError('INVALID_EMAIL');
    const code: string | null = await ctx.runMutation(
      internal.cloudAccess.issueCode,
      { email: address },
    );
    if (code) {
      await ctx.scheduler.runAfter(0, internal.cloudAccess.sendCode, {
        email: address,
        code,
      });
    }
    return { ok: true };
  },
});

// Sends the code. A delivery failure is logged for the team and never shown:
// the page has already answered, the same way, for every address.
export const sendCode = internalAction({
  args: { email: v.string(), code: v.string() },
  returns: v.null(),
  handler: async (_ctx, { email, code }) => {
    try {
      await sendCloudCodeEmail(email, code);
    } catch (err) {
      console.error('[cloud] code e-mail failed', String(err));
    }
    return null;
  },
});

// Issues the code for a listed address, or nothing. The caps run BEFORE the
// list is read, so a stranger and a guest meet the same limits.
export const issueCode = internalMutation({
  args: { email: v.string() },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, { email }) => {
    await enforcePublicFormLimit(ctx, 'cloudAccess');
    await enforceRateLimit(ctx, {
      key: `cloudCodeSend:${email}`,
      ...CLOUD_RATE_LIMITS.codeSend,
    });
    const guest = await ctx.db
      .query('cloudGuests')
      .withIndex('by_email', (q) => q.eq('email', email))
      .unique();
    if (!guest || guest.removedAt !== undefined) return null;

    // One live code per address: a new request replaces the old one.
    const old = await ctx.db
      .query('cloudCodes')
      .withIndex('by_email', (q) => q.eq('email', email))
      .take(5);
    for (const row of old) await ctx.db.delete(row._id);

    const code = generateCloudCode();
    const salt = randomHex(16);
    const now = Date.now();
    await ctx.db.insert('cloudCodes', {
      email,
      salt,
      codeHash: await hashCode(code, email, salt),
      expiresAt: now + CLOUD_LIMITS.codeTtlMs,
      attempts: 0,
      createdAt: now,
    });
    // Tests and local development only: the same gate as the site's own codes.
    if (process.env.AUTH_DEV_OTP === 'true') {
      await ctx.db.insert('devOtpCodes', {
        email,
        code,
        purpose: 'cloud',
        createdAt: now,
      });
    }
    await recordCloud(ctx, {
      action: 'code_requested',
      actorEmail: email,
      actorGuestId: guest._id,
      targetKind: 'guest',
      targetId: guest._id,
      targetLabel: email,
    });
    return code;
  },
});

export const verifyCode = action({
  args: { email: v.string(), code: v.string() },
  returns: v.object({
    token: v.string(),
    expiresAt: v.number(),
    role: cloudRole,
  }),
  handler: async (ctx, { email, code }) => {
    const address = parseCloudEmail(email);
    if (!address) throw new ConvexError(INVALID_CODE);
    const verdict: {
      ok: boolean;
      token?: string;
      expiresAt?: number;
      role?: 'reader' | 'contributor' | 'manager';
    } = await ctx.runMutation(internal.cloudAccess.checkCode, {
      email: address,
      code: code.trim(),
    });
    if (!verdict.ok || !verdict.token) throw new ConvexError(INVALID_CODE);
    return {
      token: verdict.token,
      expiresAt: verdict.expiresAt!,
      role: verdict.role!,
    };
  },
});

export const checkCode = internalMutation({
  args: { email: v.string(), code: v.string() },
  returns: v.object({
    ok: v.boolean(),
    token: v.optional(v.string()),
    expiresAt: v.optional(v.number()),
    role: v.optional(cloudRole),
  }),
  handler: async (ctx, { email, code }) => {
    await enforcePublicFormLimit(ctx, 'cloudAccess');
    await enforceRateLimit(ctx, {
      key: `cloudCodeVerify:${email}`,
      ...CLOUD_RATE_LIMITS.codeVerify,
    });
    const refused = { ok: false } as const;
    const guest = await ctx.db
      .query('cloudGuests')
      .withIndex('by_email', (q) => q.eq('email', email))
      .unique();
    // A stranger, a removed guest and a wrong code look the same from outside
    // — and write nothing: the journal cannot be filled by guessing addresses.
    if (!guest || guest.removedAt !== undefined) return refused;

    const row = await ctx.db
      .query('cloudCodes')
      .withIndex('by_email', (q) => q.eq('email', email))
      .first();
    const now = Date.now();
    const fail = async () => {
      await recordCloud(ctx, {
        action: 'sign_in_failed',
        actorEmail: email,
        actorGuestId: guest._id,
        targetKind: 'guest',
        targetId: guest._id,
        targetLabel: email,
      });
      return refused;
    };
    if (!row) return await fail();
    if (row.expiresAt <= now || row.attempts >= CLOUD_LIMITS.codeMaxAttempts) {
      await ctx.db.delete(row._id);
      return await fail();
    }

    const given = await hashCode(code, email, row.salt);
    if (!timingSafeEqual(given, row.codeHash)) {
      const attempts = row.attempts + 1;
      if (attempts >= CLOUD_LIMITS.codeMaxAttempts) {
        // The code is burnt: the right one no longer works either.
        await ctx.db.delete(row._id);
      } else {
        await ctx.db.patch(row._id, { attempts });
      }
      return await fail();
    }

    await ctx.db.delete(row._id);
    const token = generateSessionToken();
    const expiresAt = now + CLOUD_LIMITS.sessionTtlMs;
    await ctx.db.insert('cloudSessions', {
      guestId: guest._id,
      tokenHash: await hashToken(token),
      createdAt: now,
      expiresAt,
    });
    await ctx.db.patch(guest._id, { lastSignInAt: now });
    await recordCloud(ctx, {
      action: 'sign_in',
      actorEmail: email,
      actorGuestId: guest._id,
      targetKind: 'guest',
      targetId: guest._id,
      targetLabel: email,
    });
    return { ok: true, token, expiresAt, role: guest.role };
  },
});

// Who the token belongs to, or null. It reads the clock because a session's
// end is a point in time; the page also keeps its own timer on `expiresAt`,
// and every mutation re-checks the session on its own.
export const me = query({
  args: { token: v.string() },
  returns: v.union(
    v.object({ email: v.string(), role: cloudRole, expiresAt: v.number() }),
    v.null(),
  ),
  handler: async (ctx, { token }) => {
    const caller = await getCloudCaller(ctx, token);
    if (!caller) return null;
    return {
      email: caller.guest.email,
      role: caller.guest.role,
      expiresAt: caller.session.expiresAt,
    };
  },
});

export const signOut = mutation({
  args: { token: v.string() },
  returns: v.null(),
  handler: async (ctx, { token }) => {
    const caller = await getCloudCaller(ctx, token);
    if (!caller) return null;
    await ctx.db.patch(caller.session._id, { revokedAt: Date.now() });
    await recordCloud(ctx, {
      action: 'sign_out',
      actorEmail: caller.guest.email,
      actorGuestId: caller.guest._id,
      targetKind: 'guest',
      targetId: caller.guest._id,
      targetLabel: caller.guest.email,
    });
    return null;
  },
});
