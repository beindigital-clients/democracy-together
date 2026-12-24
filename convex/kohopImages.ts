import { v, ConvexError } from 'convex/values';
import { action, internalMutation, mutation, query } from './_generated/server';
import { internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import { getAuthUserId } from '@convex-dev/auth/server';
import { recordAudit } from './lib/audit';
import { AUDIT } from './lib/auditActions';
import { enforceRateLimit } from './lib/rateLimit';
import {
  getActiveUserById,
  requireNetworkRole,
  requireReviewChief,
} from './lib/rbac';
import { canAuthorKohop, canValidatePublications } from './lib/roles';
import {
  requireOwnAssignment,
  requireOwnContribution,
  versionOf,
} from './lib/kohopAccess';
import { KOHOP_BOUNDS } from './lib/kohop';
import {
  KOHOP_IMAGE_BOUNDS,
  KOHOP_IMAGE_KINDS,
  sniffImageType,
  validateImageMeta,
} from './lib/kohopImages';
import {
  MAX_IMAGE_ROWS,
  ownImagesNamed,
  removeBlob,
  toImageView,
  type ImageView,
} from './lib/kohopImageRead';
import { assertFreshUpload } from './lib/storageDiscard';
import { EDITABLE } from './kohop';

// KOHOP — the photographs of a text: one cover, and up to six images in the
// body. The rules (formats, sizes, texts) are in `lib/kohopImages.ts`; this file
// is the door. What was decided with the client:
//   - the author uploads while the text is editable (draft, returned);
//   - the real type is read from the first bytes, never from the file name;
//   - an image is private until the text is published;
//   - the editorial team can hide a published image, with a reason, in one move;
//   - a file no version uses any more is deleted after a day.

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

const imageKind = v.union(...KOHOP_IMAGE_KINDS.map((k) => v.literal(k)));

export const imageView = v.object({
  id: v.id('kohopImages'),
  kind: imageKind,
  alt: v.string(),
  credit: v.string(),
  url: v.union(v.string(), v.null()),
  hidden: v.boolean(),
});

function refuse(code: string): never {
  throw new ConvexError(code);
}

/** A one-time address to upload a file to. Only for an editable text of the caller. */
export const generateUploadUrl = mutation({
  args: { contributionId: v.id('kohopContributions') },
  returns: v.string(),
  handler: async (ctx, { contributionId }) => {
    const { user, contribution } = await requireOwnContribution(
      ctx,
      contributionId,
    );
    if (!EDITABLE.includes(contribution.stage)) refuse('NOT_EDITABLE');
    await enforceRateLimit(ctx, {
      key: `kohop:image:${user._id}`,
      max: 20,
      windowMs: HOUR,
    });
    return await ctx.storage.generateUploadUrl();
  },
});

// The ACTION reads the file (a mutation cannot), recognizes its type from its
// first bytes, then hands the recording to an internal mutation that redoes the
// ownership and window checks. A refused file is deleted from storage at once.
export const register = action({
  args: {
    contributionId: v.id('kohopContributions'),
    storageId: v.id('_storage'),
    kind: imageKind,
    alt: v.string(),
    credit: v.string(),
    rightsDeclared: v.boolean(),
  },
  returns: v.id('kohopImages'),
  handler: async (ctx, args): Promise<Id<'kohopImages'>> => {
    const userId = await getAuthUserId(ctx);
    if (!userId) refuse('NOT_AUTHENTICATED');
    // Suspended account or missing second factor: the full guard.
    await ctx.runQuery(internal.accounts.selfForAction, {});

    const storageId = args.storageId;
    const discard = async (code: string): Promise<never> => {
      await ctx.runMutation(internal.projectCalls.discardUpload, { storageId });
      throw new ConvexError(code);
    };

    const meta = validateImageMeta(args);
    if (!meta.ok) return await discard(meta.code);

    const blob = await ctx.storage.get(args.storageId);
    if (!blob || blob.size === 0) return await discard('INVALID_FILE');
    if (blob.size > KOHOP_IMAGE_BOUNDS.maxBytes) {
      return await discard('FILE_TOO_LARGE');
    }
    const head = new Uint8Array(await blob.slice(0, 16).arrayBuffer());
    const contentType = sniffImageType(head);
    if (!contentType) return await discard('INVALID_FILE');

    let imageId: Id<'kohopImages'>;
    try {
      imageId = await ctx.runMutation(internal.kohopImages.record, {
        userId,
        contributionId: args.contributionId,
        storageId,
        kind: args.kind,
        alt: meta.alt,
        credit: meta.credit,
        contentType,
        bytes: blob.size,
      });
    } catch (err) {
      await ctx.runMutation(internal.projectCalls.discardUpload, { storageId });
      throw err;
    }

    // The browser's POST names its own Content-Type, and the storage URL serves
    // the file with it. Once the upload is accepted (it is fresh and the
    // author's), store the checked bytes again under the type read from them,
    // so a picture can never be served as a web page.
    if (blob.type !== contentType) {
      try {
        const copy = await ctx.storage.store(
          new Blob([await blob.arrayBuffer()], { type: contentType }),
        );
        await ctx.runMutation(internal.kohopImages.swapFile, {
          imageId,
          storageId: copy,
        });
      } catch (err) {
        // Better no image than one served with a type the author chose.
        await ctx.runMutation(internal.kohopImages.drop, { imageId });
        throw err;
      }
    }
    return imageId;
  },
});

/** Points an image at its re-stored copy and deletes the first upload. */
export const swapFile = internalMutation({
  args: { imageId: v.id('kohopImages'), storageId: v.id('_storage') },
  returns: v.null(),
  handler: async (ctx, { imageId, storageId }) => {
    const image = await ctx.db.get(imageId);
    if (!image) refuse('NOT_FOUND');
    await ctx.db.patch(imageId, { storageId });
    await removeBlob(ctx, image.storageId);
    return null;
  },
});

/** Removes an image row and its file (a registration that failed half way). */
export const drop = internalMutation({
  args: { imageId: v.id('kohopImages') },
  returns: v.null(),
  handler: async (ctx, { imageId }) => {
    const image = await ctx.db.get(imageId);
    if (!image) return null;
    await removeBlob(ctx, image.storageId);
    await ctx.db.delete(imageId);
    return null;
  },
});

export const record = internalMutation({
  args: {
    userId: v.id('users'),
    contributionId: v.id('kohopContributions'),
    storageId: v.id('_storage'),
    kind: imageKind,
    alt: v.string(),
    credit: v.string(),
    contentType: v.string(),
    bytes: v.number(),
  },
  returns: v.id('kohopImages'),
  handler: async (ctx, args) => {
    const user = await getActiveUserById(ctx, args.userId);
    if (!user || !canAuthorKohop(user)) refuse('FORBIDDEN');
    const contribution = await ctx.db.get(args.contributionId);
    // Someone else's file reads as non-existent, never as forbidden.
    if (!contribution || contribution.authorUserId !== user._id) {
      refuse('NOT_FOUND');
    }
    if (!EDITABLE.includes(contribution.stage)) refuse('NOT_EDITABLE');
    // Only a file uploaded a moment ago may be attached: a storage id is not a
    // secret, and an old public blob must not become "my image".
    await assertFreshUpload(ctx, args.storageId);
    const rows = await ctx.db
      .query('kohopImages')
      .withIndex('by_contribution', (q) =>
        q.eq('contributionId', args.contributionId),
      )
      .take(MAX_IMAGE_ROWS + 1);
    if (rows.length >= MAX_IMAGE_ROWS) refuse('TOO_MANY_IMAGES');

    const now = Date.now();
    return await ctx.db.insert('kohopImages', {
      contributionId: args.contributionId,
      storageId: args.storageId,
      kind: args.kind,
      alt: args.alt,
      credit: args.credit,
      contentType: args.contentType,
      bytes: args.bytes,
      rightsDeclaredAt: now,
      uploadedBy: user._id,
      createdAt: now,
    });
  },
});

// --- Reading -------------------------------------------------------------------

/** The author's own images (a hidden one has no address). */
export const mine = query({
  args: { contributionId: v.id('kohopContributions') },
  returns: v.array(imageView),
  handler: async (ctx, { contributionId }) => {
    await requireOwnContribution(ctx, contributionId);
    const rows = await ctx.db
      .query('kohopImages')
      .withIndex('by_contribution', (q) =>
        q.eq('contributionId', contributionId),
      )
      .take(MAX_IMAGE_ROWS);
    return await Promise.all(rows.map((r) => toImageView(ctx, r)));
  },
});

/**
 * The images of a text for the people who may read it before publication AS
 * ITS TEAM: the author, the review chief and the handling editor. Anyone else
 * gets "not found". The review chief also sees a hidden image, to judge it.
 * (A reviewer has `forReview`: only what their own reading shows.)
 */
export const forReading = query({
  args: { contributionId: v.id('kohopContributions') },
  returns: v.array(imageView),
  handler: async (ctx, { contributionId }): Promise<ImageView[]> => {
    const user = await requireNetworkRole(ctx, 'visiteur');
    const contribution = await ctx.db.get(contributionId);
    if (!contribution) refuse('NOT_FOUND');
    const isChief = canValidatePublications(user);
    const allowed =
      isChief ||
      contribution.authorUserId === user._id ||
      contribution.handlingEditorId === user._id;
    if (!allowed) refuse('NOT_FOUND');
    const rows = await ctx.db
      .query('kohopImages')
      .withIndex('by_contribution', (q) =>
        q.eq('contributionId', contributionId),
      )
      .take(MAX_IMAGE_ROWS);
    return await Promise.all(rows.map((r) => toImageView(ctx, r, isChief)));
  },
});

/**
 * The images a reviewer sees: the ones in the version they were asked to read,
 * and only once they have accepted the invitation (the text itself is held back
 * until then). The reviewer never learns the contribution's identifier.
 */
export const forReview = query({
  // A string: the identifier comes from the URL (a malformed one reads as
  // "not found", like `kohopReviews.assignment`).
  args: { reviewerId: v.string() },
  returns: v.array(imageView),
  handler: async (ctx, args): Promise<ImageView[]> => {
    const reviewerId = ctx.db.normalizeId('kohopReviewers', args.reviewerId);
    if (!reviewerId) return [];
    let found;
    try {
      found = await requireOwnAssignment(ctx, reviewerId);
    } catch (err) {
      if (err instanceof ConvexError && err.data === 'NOT_FOUND') return [];
      throw err;
    }
    const { reviewer, contribution } = found;
    if (reviewer.status !== 'accepted' && reviewer.status !== 'submitted') {
      return [];
    }
    const versionNumber =
      contribution.reviewedVersion ?? contribution.submittedVersion;
    const version =
      versionNumber !== undefined
        ? await versionOf(ctx, contribution._id, versionNumber)
        : null;
    if (!version) return [];
    const { rows } = await ownImagesNamed(
      ctx,
      contribution._id,
      version.body,
      version.coverImageId,
    );
    return await Promise.all(rows.map((r) => toImageView(ctx, r)));
  },
});

// --- Editorial hiding ------------------------------------------------------------

/**
 * Hides an image (rights challenged, a person who can be recognized) or shows it
 * again. The text stays published; the image gives way to its alternative text.
 * The reason is kept, and the move is written to the audit log.
 */
export const setHidden = mutation({
  args: {
    imageId: v.id('kohopImages'),
    hidden: v.boolean(),
    reason: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, { imageId, hidden, reason }) => {
    const chief = await requireReviewChief(ctx);
    const image = await ctx.db.get(imageId);
    if (!image) refuse('NOT_FOUND');
    const now = Date.now();
    if (hidden) {
      const why = reason?.trim() ?? '';
      if (why.length < KOHOP_BOUNDS.reason.min) refuse('REASON_REQUIRED');
      if (why.length > KOHOP_BOUNDS.reason.max) refuse('REASON_REQUIRED');
      await ctx.db.patch(imageId, {
        hidden: { reason: why, by: chief._id, at: now },
      });
      await recordAudit(ctx, {
        actorId: chief._id,
        action: AUDIT.KOHOP_IMAGE_HIDDEN,
        targetId: imageId,
        metadata: { contributionId: image.contributionId, reason: why },
      });
    } else {
      // The cleanup deletes a hidden image's file after a day: past that, there
      // is nothing left to show again.
      if (!(await ctx.db.system.get(image.storageId))) refuse('INVALID_IMAGE');
      await ctx.db.patch(imageId, { hidden: undefined });
      await recordAudit(ctx, {
        actorId: chief._id,
        action: AUDIT.KOHOP_IMAGE_SHOWN,
        targetId: imageId,
        metadata: { contributionId: image.contributionId },
      });
    }
    return null;
  },
});

// --- Clean-up ----------------------------------------------------------------------

const PURGE_BATCH = 25;
// A contribution never has this many versions; if it somehow does, none of its
// images is deleted (better a file kept than a used image lost).
const PURGE_VERSIONS_MAX = 200;

/**
 * The daily cleanup, a page of images at a time (it reschedules itself):
 *  - an image no version names any more (an upload never put in the text, a
 *    replaced cover) is deleted, file and row, once it is a day old;
 *  - a HIDDEN image loses its file a day after it was hidden: the row stays, so
 *    the hiding and its reason stay on record, but the picture is gone for good.
 */
export const purgeOrphans = internalMutation({
  args: { cursor: v.optional(v.union(v.string(), v.null())) },
  returns: v.number(),
  handler: async (ctx, { cursor }) => {
    const cutoff = Date.now() - DAY;
    const page = await ctx.db
      .query('kohopImages')
      .withIndex('by_createdAt', (q) => q.lt('createdAt', cutoff))
      .paginate({ numItems: PURGE_BATCH, cursor: cursor ?? null });
    // What each contribution's versions name, read once per contribution.
    const named = new Map<
      string,
      { text: string; covers: Set<string> } | null
    >();
    const namedBy = async (contributionId: Id<'kohopContributions'>) => {
      const known = named.get(contributionId);
      if (known !== undefined) return known;
      const versions = await ctx.db
        .query('kohopVersions')
        .withIndex('by_contribution_and_version', (q) =>
          q.eq('contributionId', contributionId),
        )
        .take(PURGE_VERSIONS_MAX + 1);
      const result =
        versions.length > PURGE_VERSIONS_MAX
          ? null
          : {
              text: versions.map((ver) => ver.body).join('\n'),
              covers: new Set(
                versions.flatMap((ver) =>
                  ver.coverImageId ? [ver.coverImageId as string] : [],
                ),
              ),
            };
      named.set(contributionId, result);
      return result;
    };
    let removed = 0;
    for (const image of page.page) {
      if (image.hidden) {
        if (image.hidden.at < cutoff) await removeBlob(ctx, image.storageId);
        continue;
      }
      const used = await namedBy(image.contributionId);
      if (
        !used ||
        used.covers.has(image._id) ||
        used.text.includes(image._id)
      ) {
        continue;
      }
      await removeBlob(ctx, image.storageId);
      await ctx.db.delete(image._id);
      removed += 1;
    }
    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, internal.kohopImages.purgeOrphans, {
        cursor: page.continueCursor,
      });
    }
    return removed;
  },
});
