import { ConvexError, v } from 'convex/values';
import {
  internalMutation,
  internalQuery,
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from './_generated/server';
import type { Id } from './_generated/dataModel';
import { requireNetworkRole } from './lib/rbac';
import { recordAudit } from './lib/audit';
import { AUDIT } from './lib/auditActions';
import {
  ATTACHMENT_FILENAME,
  DOCUMENT_KINDS,
  DOCUMENT_MAX_BYTES,
  type DocumentKind,
  type LetterLocale,
} from './lib/cercleDocuments';

// THE FILES ATTACHED TO THE INVITATION TO THE CERCLE.
//
// One document, in French and in English: the "Plaquette Cercle des amis". An
// administrator uploads it from the Cercle's mailing screen; it is attached to
// the message of every recipient, and a recipient whose language lacks it gets
// NO invitation: a message that promises an attachment never leaves without it.

const kindValidator = v.literal('brochure');
const langValidator = v.union(v.literal('fr'), v.literal('en'));

async function registerImpl(
  ctx: MutationCtx,
  args: {
    kind: DocumentKind;
    locale: LetterLocale;
    storageId: Id<'_storage'>;
    filename: string;
  },
  actorId: Id<'users'> | undefined,
): Promise<void> {
  const file = await ctx.db.system.get('_storage', args.storageId);
  if (!file) throw new ConvexError('FILE_NOT_FOUND');
  // A PDF, of a size an e-mail can carry (the provider's limit is 40 MB
  // for the whole message, after encoding).
  if (file.contentType !== 'application/pdf') {
    await ctx.storage.delete(args.storageId);
    throw new ConvexError('NOT_A_PDF');
  }
  if (file.size > DOCUMENT_MAX_BYTES) {
    await ctx.storage.delete(args.storageId);
    throw new ConvexError('FILE_TOO_LARGE');
  }
  const filename = args.filename.trim().replace(/[\\/\r\n]+/g, '-');
  if (!filename || filename.length > 120 || !/\.pdf$/i.test(filename)) {
    await ctx.storage.delete(args.storageId);
    throw new ConvexError('INVALID_FILENAME');
  }
  const existing = await ctx.db
    .query('cercleDocuments')
    .withIndex('by_kind_and_locale', (q) =>
      q.eq('kind', args.kind).eq('locale', args.locale),
    )
    .take(10);
  // One document per kind and language: the new one replaces the old one,
  // whose file goes too.
  for (const old of existing) {
    if (old.storageId !== args.storageId) {
      await ctx.storage.delete(old.storageId);
    }
    await ctx.db.delete(old._id);
  }
  await ctx.db.insert('cercleDocuments', {
    kind: args.kind,
    locale: args.locale,
    storageId: args.storageId,
    filename,
    size: file.size,
    uploadedAt: Date.now(),
    ...(actorId ? { uploadedBy: actorId } : {}),
  });
  await recordAudit(ctx, {
    ...(actorId ? { actorId } : {}),
    action: AUDIT.CERCLE_DOCUMENT_UPLOADED,
    targetId: `${args.kind}:${args.locale}`,
    metadata: { size: file.size },
  });
}

// --- Administrator ------------------------------------------------------------------

export const generateUploadUrl = mutation({
  args: {},
  returns: v.string(),
  handler: async (ctx) => {
    await requireNetworkRole(ctx, 'admin');
    return await ctx.storage.generateUploadUrl();
  },
});

export const registerDocument = mutation({
  args: {
    kind: kindValidator,
    locale: langValidator,
    storageId: v.id('_storage'),
    filename: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const admin = await requireNetworkRole(ctx, 'admin');
    await registerImpl(ctx, args, admin._id);
    return null;
  },
});

export const removeDocument = mutation({
  args: { kind: kindValidator, locale: langValidator },
  returns: v.null(),
  handler: async (ctx, { kind, locale }) => {
    const admin = await requireNetworkRole(ctx, 'admin');
    const rows = await ctx.db
      .query('cercleDocuments')
      .withIndex('by_kind_and_locale', (q) =>
        q.eq('kind', kind).eq('locale', locale),
      )
      .take(10);
    for (const row of rows) {
      await ctx.storage.delete(row.storageId);
      await ctx.db.delete(row._id);
    }
    if (rows.length > 0) {
      await recordAudit(ctx, {
        actorId: admin._id,
        action: AUDIT.CERCLE_DOCUMENT_REMOVED,
        targetId: `${kind}:${locale}`,
      });
    }
    return null;
  },
});

export const listDocuments = query({
  args: {},
  returns: v.array(
    v.object({
      kind: kindValidator,
      locale: langValidator,
      filename: v.string(),
      size: v.number(),
      uploadedAt: v.number(),
    }),
  ),
  handler: async (ctx) => {
    await requireNetworkRole(ctx, 'admin');
    // At most 1 kind x 2 languages (rows of the retired kinds are ignored).
    const rows = await ctx.db
      .query('cercleDocuments')
      .withIndex('by_kind_and_locale', (q) => q.eq('kind', 'brochure'))
      .take(10);
    return rows.map((r) => ({
      kind: 'brochure' as const,
      locale: r.locale,
      filename: r.filename,
      size: r.size,
      uploadedAt: r.uploadedAt,
    }));
  },
});

// --- From the command line (`npx convex run`), for the upload script ------------------------
//
// Internal functions: no sign-in, run by whoever holds the deployment's key.

export const _generateUploadUrl = internalMutation({
  args: {},
  returns: v.string(),
  handler: async (ctx) => await ctx.storage.generateUploadUrl(),
});

export const _registerDocument = internalMutation({
  args: {
    kind: kindValidator,
    locale: langValidator,
    storageId: v.id('_storage'),
    filename: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    await registerImpl(ctx, args, undefined);
    return null;
  },
});

// --- What the sending reads --------------------------------------------------------------

/**
 * The attachment of an invitation in one language, as an address the mail
 * provider downloads from, under the name the recipient sees. Null when it is
 * missing: nothing is sent in that language.
 */
async function filesFor(
  ctx: QueryCtx,
  locale: LetterLocale,
): Promise<{ kind: DocumentKind; filename: string; path: string }[] | null> {
  const out: { kind: DocumentKind; filename: string; path: string }[] = [];
  for (const kind of DOCUMENT_KINDS) {
    const row = await ctx.db
      .query('cercleDocuments')
      .withIndex('by_kind_and_locale', (q) =>
        q.eq('kind', kind).eq('locale', locale),
      )
      .first();
    if (!row) return null;
    const path = await ctx.storage.getUrl(row.storageId);
    if (!path) return null;
    out.push({ kind, filename: ATTACHMENT_FILENAME[locale], path });
  }
  return out;
}

const fileValidator = v.object({
  kind: kindValidator,
  filename: v.string(),
  path: v.string(),
});

export const _invitationFiles = internalQuery({
  args: {},
  returns: v.object({
    fr: v.union(v.array(fileValidator), v.null()),
    en: v.union(v.array(fileValidator), v.null()),
  }),
  handler: async (ctx) => ({
    fr: await filesFor(ctx, 'fr'),
    en: await filesFor(ctx, 'en'),
  }),
});

async function missingImpl(
  ctx: QueryCtx,
  locales: readonly LetterLocale[],
): Promise<{ kind: DocumentKind; locale: LetterLocale }[]> {
  const missing: { kind: DocumentKind; locale: LetterLocale }[] = [];
  for (const locale of locales) {
    for (const kind of DOCUMENT_KINDS) {
      const row = await ctx.db
        .query('cercleDocuments')
        .withIndex('by_kind_and_locale', (q) =>
          q.eq('kind', kind).eq('locale', locale),
        )
        .first();
      if (!row) missing.push({ kind, locale });
    }
  }
  return missing;
}

/** Which (kind, language) pairs are still missing among the given languages. */
export const _missingDocuments = internalQuery({
  args: { locales: v.array(langValidator) },
  returns: v.array(v.object({ kind: kindValidator, locale: langValidator })),
  handler: async (ctx, { locales }) => missingImpl(ctx, locales),
});

/** Same, for the screen (the president sees what to upload). */
export const missingDocuments = query({
  args: {},
  returns: v.array(v.object({ kind: kindValidator, locale: langValidator })),
  handler: async (ctx) => {
    await requireNetworkRole(ctx, 'admin');
    return missingImpl(ctx, ['fr', 'en']);
  },
});
