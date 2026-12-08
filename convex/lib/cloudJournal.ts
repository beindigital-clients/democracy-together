import type { MutationCtx } from '../_generated/server';
import type { Doc, Id } from '../_generated/dataModel';

// THE CLOUD JOURNAL — the one place a line is written (convex/lib/tables/
// cloud.ts, `cloudJournal`). Append-only by construction: this module exposes
// an insert and nothing else, and `convex/cloud-journal.test.ts` fails if any
// other function patches, replaces or deletes a journal row.

export type CloudJournalEntry = Pick<
  Doc<'cloudJournal'>,
  | 'action'
  | 'actorEmail'
  | 'actorGuestId'
  | 'actorUserId'
  | 'targetKind'
  | 'targetId'
  | 'targetLabel'
  | 'fileId'
  | 'version'
  | 'detail'
>;

export async function recordCloud(
  ctx: MutationCtx,
  entry: CloudJournalEntry,
): Promise<Id<'cloudJournal'>> {
  return await ctx.db.insert('cloudJournal', { ...entry, at: Date.now() });
}
