import { ConvexError } from 'convex/values';
import type { MutationCtx, QueryCtx } from '../_generated/server';
import type { Doc, Id } from '../_generated/dataModel';
import { KOHOP_IMAGE_BOUNDS } from './kohopImages';
import { extractImageIds } from './kohopText';

// KOHOP — reading and checking the photographs of a text on the server side.
// The pure rules are in `kohopImages.ts`; this file is what needs the database.

/** What a reader gets about one image. `url` is null while it is hidden. */
export type ImageView = {
  id: Id<'kohopImages'>;
  kind: 'cover' | 'body';
  alt: string;
  credit: string;
  url: string | null;
  hidden: boolean;
};

/** How many image rows one contribution may hold (anti-abuse, not a product limit). */
export const MAX_IMAGE_ROWS = 40;

/**
 * The images a text names, as the contribution's OWN rows. An id that does not
 * exist, or belongs to another contribution, is reported as missing: a text can
 * never show someone else's photograph by naming its id.
 */
export async function ownImagesNamed(
  ctx: QueryCtx | MutationCtx,
  contributionId: Id<'kohopContributions'>,
  markdown: string,
  coverImageId?: Id<'kohopImages'>,
): Promise<{
  rows: Doc<'kohopImages'>[];
  missing: string[];
}> {
  const rows: Doc<'kohopImages'>[] = [];
  const missing: string[] = [];
  const wanted = [
    ...extractImageIds(markdown),
    ...(coverImageId ? [coverImageId as string] : []),
  ];
  for (const raw of new Set(wanted)) {
    const id = ctx.db.normalizeId('kohopImages', raw);
    const row = id ? await ctx.db.get(id) : null;
    if (!row || row.contributionId !== contributionId) missing.push(raw);
    else rows.push(row);
  }
  return { rows, missing };
}

/**
 * Checks a version's images before it is saved: every named image is one of
 * this contribution's, a hidden one is refused, the cover is a cover, an image
 * in the text is a body image, and the text names at most `maxInText` images.
 * Throws a `ConvexError` code.
 */
export async function assertImagesUsable(
  ctx: QueryCtx | MutationCtx,
  contributionId: Id<'kohopContributions'>,
  markdown: string,
  coverImageId?: Id<'kohopImages'>,
): Promise<void> {
  const inText = extractImageIds(markdown);
  if (inText.length > KOHOP_IMAGE_BOUNDS.maxInText) {
    throw new ConvexError('TOO_MANY_IMAGES');
  }
  const { rows, missing } = await ownImagesNamed(
    ctx,
    contributionId,
    markdown,
    coverImageId,
  );
  if (missing.length > 0) throw new ConvexError('INVALID_IMAGE');
  for (const row of rows) {
    if (row.hidden) throw new ConvexError('INVALID_IMAGE');
    const asCover = coverImageId !== undefined && row._id === coverImageId;
    if (asCover ? row.kind !== 'cover' : row.kind !== 'body') {
      throw new ConvexError('INVALID_IMAGE');
    }
  }
}

/**
 * The cover a NEW version of the same text inherits: the previous version's
 * cover, unless it is gone, someone else's, or hidden. Revisions and copy-edits
 * have no cover field of their own, so without this the cover would vanish at
 * the first revision.
 */
export async function carriedCover(
  ctx: QueryCtx | MutationCtx,
  contributionId: Id<'kohopContributions'>,
  coverImageId: Id<'kohopImages'> | undefined,
): Promise<Id<'kohopImages'> | undefined> {
  if (!coverImageId) return undefined;
  const row = await ctx.db.get(coverImageId);
  if (!row || row.contributionId !== contributionId || row.hidden) {
    return undefined;
  }
  return row._id;
}

/** Deletes a stored file; a file already gone is not an error. */
export async function removeBlob(
  ctx: MutationCtx,
  storageId: Id<'_storage'>,
): Promise<void> {
  if (await ctx.db.system.get(storageId)) await ctx.storage.delete(storageId);
}

/** One row as a reader sees it. `showHidden`: the review chief judges the image. */
export async function toImageView(
  ctx: QueryCtx,
  row: Doc<'kohopImages'>,
  showHidden = false,
): Promise<ImageView> {
  const hidden = row.hidden !== undefined;
  return {
    id: row._id,
    kind: row.kind,
    alt: row.alt,
    credit: row.credit,
    url: hidden && !showHidden ? null : await ctx.storage.getUrl(row.storageId),
    hidden,
  };
}
