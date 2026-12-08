import { ConvexError } from 'convex/values';
import type { MutationCtx, QueryCtx } from '../_generated/server';
import type { Doc } from '../_generated/dataModel';
import { cloudRoleAtLeast, hashToken, type CloudRole } from './cloud';

// THE CLOUD GUARD. Every cloud function that is not a door (code request, code
// check) goes through `requireCloudGuest`: it is the only barrier, so it is
// the only place that decides.
//
// The token travels as an argument, never as an identity: a guest has no
// Convex Auth account. Only its hash is stored. A session is valid when it is
// not revoked, not past its end, and its guest is still on the list — removing
// a guest therefore ends their sessions at once, with no sweep to wait for.

export type CloudCaller = {
  session: Doc<'cloudSessions'>;
  guest: Doc<'cloudGuests'>;
};

export async function getCloudCaller(
  ctx: QueryCtx | MutationCtx,
  token: string,
): Promise<CloudCaller | null> {
  // A token is 64 hex characters; anything else is refused before any read.
  if (!/^[0-9a-f]{64}$/.test(token)) return null;
  const tokenHash = await hashToken(token);
  const found = await ctx.db
    .query('cloudSessions')
    .withIndex('by_tokenHash', (q) => q.eq('tokenHash', tokenHash))
    .unique();
  if (!found || found.revokedAt !== undefined) return null;
  if (found.expiresAt <= Date.now()) return null;
  const guest = await ctx.db.get(found.guestId);
  if (!guest || guest.removedAt !== undefined) return null;
  return { session: found, guest };
}

/**
 * The signed-in guest, at least `min`. Throws `UNAUTHENTICATED` (no valid
 * session) or `FORBIDDEN` (valid session, role too low).
 */
export async function requireCloudGuest(
  ctx: QueryCtx | MutationCtx,
  token: string,
  min: CloudRole = 'reader',
): Promise<CloudCaller> {
  const caller = await getCloudCaller(ctx, token);
  if (!caller) throw new ConvexError('UNAUTHENTICATED');
  if (!cloudRoleAtLeast(caller.guest.role, min)) {
    throw new ConvexError('FORBIDDEN');
  }
  return caller;
}
