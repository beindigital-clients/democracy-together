import { ConvexError } from 'convex/values';
import type { MutationCtx, QueryCtx } from '../_generated/server';
import type { Id } from '../_generated/dataModel';

// A refused upload is removed from storage so no orphan stays behind. But a
// storage id is NOT a secret (public PDFs, logos and reports expose theirs in
// their URL) and a blob has no owner. An action that deletes the id it was
// handed, with no other check, lets any signed-in caller destroy a file they
// merely know the id of: call the action with a foreign record, let it throw,
// and the catch block deletes the blob.
//
// Rule: only a blob uploaded in the last minutes may be discarded. A caller
// cannot know the id of a blob that was uploaded a moment ago and is not yet
// attached to anything, so the window closes the hole. Same rule as the cloud
// space (`convex/cloudFiles.ts`, `uploadContext`).
export const DISCARD_WINDOW_MS = 15 * 60 * 1000;

/** True when the blob exists and was uploaded less than DISCARD_WINDOW_MS ago. */
export async function isFreshUpload(
  ctx: Pick<QueryCtx, 'db'>,
  storageId: Id<'_storage'>,
  now: number = Date.now(),
): Promise<boolean> {
  const meta = await ctx.db.system.get(storageId);
  return meta !== null && now - meta._creationTime < DISCARD_WINDOW_MS;
}

// A caller may only ATTACH a file it has just uploaded. Without this, an
// existing public blob (a publication PDF, someone's logo or photo) can be
// attached to the caller's own record, and the ordinary replace / remove /
// reject paths then delete it as "the caller's file".
export async function assertFreshUpload(
  ctx: Pick<QueryCtx, 'db'>,
  storageId: Id<'_storage'>,
  now: number = Date.now(),
): Promise<void> {
  if (!(await isFreshUpload(ctx, storageId, now))) {
    throw new ConvexError('INVALID_FILE');
  }
}

/**
 * Deletes the blob only if it was uploaded less than DISCARD_WINDOW_MS ago.
 * Returns whether it was deleted. A missing or older blob is left untouched.
 */
export async function discardFreshUpload(
  ctx: Pick<MutationCtx, 'db' | 'storage'>,
  storageId: Id<'_storage'>,
  now: number = Date.now(),
): Promise<boolean> {
  if (!(await isFreshUpload(ctx, storageId, now))) return false;
  await ctx.storage.delete(storageId);
  return true;
}
