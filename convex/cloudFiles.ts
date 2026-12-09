import { ConvexError, v } from 'convex/values';
import { internal } from './_generated/api';
import {
  action,
  internalMutation,
  internalQuery,
  mutation,
  query,
} from './_generated/server';
import type { MutationCtx, QueryCtx } from './_generated/server';
import type { Doc, Id } from './_generated/dataModel';
import {
  CLOUD_HEADER_BYTES,
  CLOUD_LIMITS,
  CLOUD_RATE_LIMITS,
  CLOUD_TICKET_TTL_MS,
  cleanCloudName,
  hashTicket,
  randomHex,
  trimPartialUtf8,
} from './lib/cloud';
import { recordCloud } from './lib/cloudJournal';
import { requireCloudGuest, type CloudCaller } from './lib/cloudSession';
import { checkFileContent, extensionOf } from './lib/fileCheck';
import { enforceRateLimit } from './lib/rateLimit';

// CLOUD SPACE — FOLDERS, DOCUMENTS, VERSIONS, DOWNLOADS (GLOSSARY.md).
//
// EVERY function takes the guest's session token and goes through
// `requireCloudGuest`; none returns a storage id, and a stored file leaves only
// through `requestDownload`, which checks the session, then writes the journal.
//
// A deletion is a TRASH: the row stays, flagged. A deleted folder hides all it
// holds without touching it (a guest reaching a file checks the whole chain of
// folders up to the root), so restoring the folder brings everything back as it
// was.
//
// An upload takes three steps, like the workspaces' (convex/workspaceFiles.ts):
//   1. `generateUploadUrl` — a contributor at least, rate-limited.
//   2. `attachFile` (ACTION) — only an action can read the blob: it checks the
//      stored size and the file's format from its first bytes, never from its
//      name or the type the browser announced.
//   3. `recordFile` (internal mutation) — re-checks the session and the names
//      in the transaction that writes.

const L = CLOUD_LIMITS;

function normalizedName(name: string): string {
  return name.toLowerCase();
}

// --- Folder chain ---------------------------------------------------------

// The folder and its ancestors, root first. NOT_FOUND when any of them is in
// the trash or missing: a guest never reaches what a deleted folder holds.
async function liveChain(
  ctx: QueryCtx | MutationCtx,
  folderId: Id<'cloudFolders'>,
): Promise<Doc<'cloudFolders'>[]> {
  const chain: Doc<'cloudFolders'>[] = [];
  let id: Id<'cloudFolders'> | undefined = folderId;
  for (let i = 0; id && i <= L.maxFolderDepth + 1; i++) {
    const folder: Doc<'cloudFolders'> | null = await ctx.db.get(id);
    if (!folder || folder.deletedAt !== undefined) {
      throw new ConvexError('NOT_FOUND');
    }
    chain.unshift(folder);
    id = folder.parentId;
  }
  return chain;
}

async function liveFile(
  ctx: QueryCtx | MutationCtx,
  fileId: Id<'cloudFiles'>,
): Promise<Doc<'cloudFiles'>> {
  const file = await ctx.db.get(fileId);
  if (!file || file.deletedAt !== undefined) throw new ConvexError('NOT_FOUND');
  if (file.folderId) await liveChain(ctx, file.folderId);
  return file;
}

// Who may change a document's content or take it down: a manager any
// document, a contributor only the ones they uploaded (QA SEC-004 — a new
// version replaces what every reader downloads, so it follows the deletion
// rule).
function canChangeFile(
  guest: Doc<'cloudGuests'>,
  file: Doc<'cloudFiles'>,
): boolean {
  if (guest.role === 'manager') return true;
  return guest.role === 'contributor' && file.createdBy === guest._id;
}

async function siblingFolders(
  ctx: QueryCtx | MutationCtx,
  parentId: Id<'cloudFolders'> | undefined,
) {
  const rows = await ctx.db
    .query('cloudFolders')
    .withIndex('by_parent', (q) => q.eq('parentId', parentId))
    .take(L.maxItemsPerFolder);
  return rows.filter((r) => r.deletedAt === undefined);
}

async function siblingFiles(
  ctx: QueryCtx | MutationCtx,
  folderId: Id<'cloudFolders'> | undefined,
) {
  const rows = await ctx.db
    .query('cloudFiles')
    .withIndex('by_folder', (q) => q.eq('folderId', folderId))
    .take(L.maxItemsPerFolder);
  return rows.filter((r) => r.deletedAt === undefined);
}

async function assertFolderNameFree(
  ctx: QueryCtx | MutationCtx,
  parentId: Id<'cloudFolders'> | undefined,
  name: string,
  ignore?: Id<'cloudFolders'>,
) {
  const taken = (await siblingFolders(ctx, parentId)).some(
    (f) => f._id !== ignore && normalizedName(f.name) === normalizedName(name),
  );
  if (taken) throw new ConvexError('NAME_TAKEN');
}

async function assertFileNameFree(
  ctx: QueryCtx | MutationCtx,
  folderId: Id<'cloudFolders'> | undefined,
  name: string,
  ignore?: Id<'cloudFiles'>,
) {
  const taken = (await siblingFiles(ctx, folderId)).some(
    (f) => f._id !== ignore && normalizedName(f.name) === normalizedName(name),
  );
  if (taken) throw new ConvexError('NAME_TAKEN');
}

function actor(c: CloudCaller) {
  return { actorEmail: c.guest.email, actorGuestId: c.guest._id };
}

async function emailsOf(
  ctx: QueryCtx | MutationCtx,
  ids: Id<'cloudGuests'>[],
): Promise<Map<Id<'cloudGuests'>, string>> {
  const out = new Map<Id<'cloudGuests'>, string>();
  for (const id of new Set(ids)) {
    const g = await ctx.db.get(id);
    if (g) out.set(id, g.email);
  }
  return out;
}

// --- Reading ---------------------------------------------------------------

export const listFolder = query({
  args: { token: v.string(), folderId: v.optional(v.id('cloudFolders')) },
  handler: async (ctx, { token, folderId }) => {
    const caller = await requireCloudGuest(ctx, token, 'reader');
    const path = folderId ? await liveChain(ctx, folderId) : [];
    const folders = await siblingFolders(ctx, folderId);
    const files = await siblingFiles(ctx, folderId);
    const emails = await emailsOf(
      ctx,
      files.map((f) => f.createdBy),
    );
    return {
      path: path.map((f) => ({ _id: f._id, name: f.name })),
      folders: folders
        .map((f) => ({ _id: f._id, name: f.name, createdAt: f.createdAt }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      files: files
        .map((f) => ({
          _id: f._id,
          name: f.name,
          size: f.latestSize,
          contentType: f.latestContentType,
          currentVersion: f.currentVersion,
          updatedAt: f.updatedAt,
          uploadedBy: emails.get(f.createdBy) ?? '',
          canDelete: canChangeFile(caller.guest, f),
          canVersion: canChangeFile(caller.guest, f),
        }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    };
  },
});

export const fileHistory = query({
  args: { token: v.string(), fileId: v.id('cloudFiles') },
  handler: async (ctx, { token, fileId }) => {
    await requireCloudGuest(ctx, token, 'reader');
    const file = await liveFile(ctx, fileId);
    const versions = await ctx.db
      .query('cloudFileVersions')
      .withIndex('by_file_and_version', (q) => q.eq('fileId', fileId))
      .order('desc')
      .take(L.maxVersionsPerFile);
    const emails = await emailsOf(
      ctx,
      versions.map((x) => x.uploadedBy),
    );
    const lines = await ctx.db
      .query('cloudJournal')
      .withIndex('by_file_and_at', (q) => q.eq('fileId', fileId))
      // Newest first: past the bound it is the oldest lines that drop out.
      .order('desc')
      .take(300);
    return {
      file: {
        _id: file._id,
        name: file.name,
        currentVersion: file.currentVersion,
        createdAt: file.createdAt,
      },
      versions: versions.map((x) => ({
        version: x.version,
        size: x.size,
        contentType: x.contentType,
        uploadedBy: emails.get(x.uploadedBy) ?? '',
        createdAt: x.createdAt,
      })),
      lines: lines.map((l) => ({
        at: l.at,
        action: l.action,
        actorEmail: l.actorEmail,
        version: l.version,
      })),
    };
  },
});

// THE ONLY DOOR TO A STORED FILE. A mutation, not a query, because opening is
// an event: it writes the journal line, then hands over a TICKET address —
// valid 60 seconds, usable once (`cloudTickets`, convex/cloudHttp.ts). Never a
// Convex storage URL: those do not expire.
export const requestDownload = mutation({
  args: {
    token: v.string(),
    fileId: v.id('cloudFiles'),
    version: v.optional(v.number()),
    kind: v.union(v.literal('open'), v.literal('download')),
  },
  returns: v.string(),
  handler: async (ctx, { token, fileId, version, kind }) => {
    const caller = await requireCloudGuest(ctx, token, 'reader');
    const file = await liveFile(ctx, fileId);
    const wanted = version ?? file.currentVersion;
    const row = await ctx.db
      .query('cloudFileVersions')
      .withIndex('by_file_and_version', (q) =>
        q.eq('fileId', fileId).eq('version', wanted),
      )
      .unique();
    if (!row) throw new ConvexError('NOT_FOUND');
    const ticket = randomHex(32);
    const now = Date.now();
    await ctx.db.insert('cloudTickets', {
      ticketHash: await hashTicket(ticket),
      sessionId: caller.session._id,
      versionId: row._id,
      kind,
      createdAt: now,
      expiresAt: now + CLOUD_TICKET_TTL_MS,
    });
    // HTTP actions live on the deployment's site address (a platform value).
    const url = `${process.env.CONVEX_SITE_URL ?? ''}/cloud/file?ticket=${ticket}`;
    await recordCloud(ctx, {
      action: kind === 'open' ? 'file_opened' : 'file_downloaded',
      ...actor(caller),
      targetKind: 'file',
      targetId: fileId,
      targetLabel: file.name,
      fileId,
      version: wanted,
    });
    return url;
  },
});

// Spends a ticket for the HTTP action that serves the bytes. Everything is
// checked AGAIN here, at the moment of reading: the ticket is unspent and
// fresh, the session that asked is still alive, the guest is still on the
// list, and the document (and its folders) is not in the trash. Any failure
// answers null — the caller cannot tell which, and neither can a guesser.
export const consumeTicket = internalMutation({
  args: { ticket: v.string() },
  returns: v.union(
    v.object({
      storageId: v.id('_storage'),
      contentType: v.string(),
      name: v.string(),
      kind: v.union(v.literal('open'), v.literal('download')),
    }),
    v.null(),
  ),
  handler: async (ctx, { ticket }) => {
    if (!/^[0-9a-f]{64}$/.test(ticket)) return null;
    const ticketHash = await hashTicket(ticket);
    const row = await ctx.db
      .query('cloudTickets')
      .withIndex('by_ticketHash', (q) => q.eq('ticketHash', ticketHash))
      .unique();
    const now = Date.now();
    if (!row || row.usedAt !== undefined || row.expiresAt <= now) return null;
    // Spent first: whatever follows, this ticket never works twice.
    await ctx.db.patch(row._id, { usedAt: now });

    const session = await ctx.db.get(row.sessionId);
    if (!session || session.revokedAt !== undefined) return null;
    if (session.expiresAt <= now) return null;
    const guest = await ctx.db.get(session.guestId);
    if (!guest || guest.removedAt !== undefined) return null;
    const version = await ctx.db.get(row.versionId);
    if (!version) return null;
    try {
      const file = await liveFile(ctx, version.fileId);
      return {
        storageId: version.storageId,
        contentType: version.contentType,
        name: file.name,
        kind: row.kind,
      };
    } catch {
      return null;
    }
  },
});

// --- Folders ---------------------------------------------------------------

export const createFolder = mutation({
  args: {
    token: v.string(),
    name: v.string(),
    parentId: v.optional(v.id('cloudFolders')),
  },
  returns: v.id('cloudFolders'),
  handler: async (ctx, { token, name, parentId }) => {
    const caller = await requireCloudGuest(ctx, token, 'contributor');
    const clean = cleanCloudName(name);
    if (!clean) throw new ConvexError('INVALID_NAME');
    const depth = parentId ? (await liveChain(ctx, parentId)).length + 1 : 1;
    if (depth > L.maxFolderDepth) throw new ConvexError('TOO_DEEP');
    await assertFolderNameFree(ctx, parentId, clean);
    const id = await ctx.db.insert('cloudFolders', {
      ...(parentId ? { parentId } : {}),
      name: clean,
      depth,
      createdBy: caller.guest._id,
      createdAt: Date.now(),
    });
    await recordCloud(ctx, {
      action: 'folder_created',
      ...actor(caller),
      targetKind: 'folder',
      targetId: id,
      targetLabel: clean,
    });
    return id;
  },
});

export const renameFolder = mutation({
  args: { token: v.string(), folderId: v.id('cloudFolders'), name: v.string() },
  returns: v.null(),
  handler: async (ctx, { token, folderId, name }) => {
    const caller = await requireCloudGuest(ctx, token, 'manager');
    const chain = await liveChain(ctx, folderId);
    const folder = chain[chain.length - 1];
    const clean = cleanCloudName(name);
    if (!clean) throw new ConvexError('INVALID_NAME');
    await assertFolderNameFree(ctx, folder.parentId, clean, folderId);
    await ctx.db.patch(folderId, { name: clean });
    await recordCloud(ctx, {
      action: 'folder_renamed',
      ...actor(caller),
      targetKind: 'folder',
      targetId: folderId,
      targetLabel: clean,
      detail: folder.name,
    });
    return null;
  },
});

// The folder and everything under it, bounded.
async function subtree(
  ctx: QueryCtx | MutationCtx,
  rootId: Id<'cloudFolders'>,
): Promise<Doc<'cloudFolders'>[]> {
  const out: Doc<'cloudFolders'>[] = [];
  const queue: Id<'cloudFolders'>[] = [rootId];
  while (queue.length > 0) {
    const id = queue.shift()!;
    const node = await ctx.db.get(id);
    if (!node) continue;
    out.push(node);
    if (out.length > 1000) throw new ConvexError('TOO_BIG');
    const kids = await ctx.db
      .query('cloudFolders')
      .withIndex('by_parent', (q) => q.eq('parentId', id))
      .take(L.maxItemsPerFolder);
    for (const k of kids) queue.push(k._id);
  }
  return out;
}

export const moveFolder = mutation({
  args: {
    token: v.string(),
    folderId: v.id('cloudFolders'),
    parentId: v.optional(v.id('cloudFolders')),
  },
  returns: v.null(),
  handler: async (ctx, { token, folderId, parentId }) => {
    const caller = await requireCloudGuest(ctx, token, 'manager');
    const chain = await liveChain(ctx, folderId);
    const folder = chain[chain.length - 1];
    const targetChain = parentId ? await liveChain(ctx, parentId) : [];
    // Not into itself, not into what it holds.
    if (targetChain.some((f) => f._id === folderId)) {
      throw new ConvexError('INVALID_MOVE');
    }
    const nodes = await subtree(ctx, folderId);
    const newDepth = targetChain.length + 1;
    const delta = newDepth - folder.depth;
    const deepest = Math.max(...nodes.map((n) => n.depth)) + delta;
    if (deepest > L.maxFolderDepth) throw new ConvexError('TOO_DEEP');
    await assertFolderNameFree(ctx, parentId, folder.name, folderId);
    for (const n of nodes)
      await ctx.db.patch(n._id, { depth: n.depth + delta });
    await ctx.db.patch(folderId, { parentId });
    await recordCloud(ctx, {
      action: 'folder_moved',
      ...actor(caller),
      targetKind: 'folder',
      targetId: folderId,
      targetLabel: folder.name,
    });
    return null;
  },
});

export const deleteFolder = mutation({
  args: { token: v.string(), folderId: v.id('cloudFolders') },
  returns: v.null(),
  handler: async (ctx, { token, folderId }) => {
    const caller = await requireCloudGuest(ctx, token, 'manager');
    const chain = await liveChain(ctx, folderId);
    const folder = chain[chain.length - 1];
    await ctx.db.patch(folderId, {
      deletedAt: Date.now(),
      deletedBy: caller.guest._id,
    });
    await recordCloud(ctx, {
      action: 'folder_deleted',
      ...actor(caller),
      targetKind: 'folder',
      targetId: folderId,
      targetLabel: folder.name,
    });
    return null;
  },
});

export const restoreFolder = mutation({
  args: { token: v.string(), folderId: v.id('cloudFolders') },
  returns: v.null(),
  handler: async (ctx, { token, folderId }) => {
    const caller = await requireCloudGuest(ctx, token, 'manager');
    const folder = await ctx.db.get(folderId);
    if (!folder || folder.deletedAt === undefined) {
      throw new ConvexError('NOT_FOUND');
    }
    if (folder.parentId) {
      try {
        await liveChain(ctx, folder.parentId);
      } catch {
        throw new ConvexError('INVALID_RESTORE');
      }
    }
    await assertFolderNameFree(ctx, folder.parentId, folder.name);
    await ctx.db.patch(folderId, {
      deletedAt: undefined,
      deletedBy: undefined,
    });
    await recordCloud(ctx, {
      action: 'folder_restored',
      ...actor(caller),
      targetKind: 'folder',
      targetId: folderId,
      targetLabel: folder.name,
    });
    return null;
  },
});

// --- Documents: upload -----------------------------------------------------

export const generateUploadUrl = mutation({
  args: { token: v.string() },
  returns: v.string(),
  handler: async (ctx, { token }) => {
    const caller = await requireCloudGuest(ctx, token, 'contributor');
    await enforceRateLimit(ctx, {
      key: `cloudUpload:${caller.guest._id}`,
      ...CLOUD_RATE_LIMITS.upload,
    });
    return await ctx.storage.generateUploadUrl();
  },
});

type UploadCheck =
  | { ok: true; size: number; sha256: string }
  | { ok: false; code: string; discardable: boolean };

// Checks before reading any byte. The session guard THROWS (an unauthorized
// caller triggers nothing, not even the blob's deletion); the other refusals
// are RETURNED, with whether the blob may be deleted: only a fresh one,
// attached to nothing — otherwise a call naming someone else's blob would get
// it deleted by a plain refusal.
export const uploadContext = internalQuery({
  args: {
    token: v.string(),
    storageId: v.id('_storage'),
    name: v.string(),
    folderId: v.optional(v.id('cloudFolders')),
    fileId: v.optional(v.id('cloudFiles')),
    now: v.number(),
  },
  handler: async (ctx, args): Promise<UploadCheck> => {
    const caller = await requireCloudGuest(ctx, args.token, 'contributor');
    const meta = await ctx.db.system.get(args.storageId);
    if (!meta) return { ok: false, code: 'INVALID_FILE', discardable: false };
    const used = await ctx.db
      .query('cloudFileVersions')
      .withIndex('by_storage', (q) => q.eq('storageId', args.storageId))
      .first();
    if (used) return { ok: false, code: 'INVALID_FILE', discardable: false };
    const discardable = args.now - meta._creationTime < L.discardWindowMs;
    const refuse = (code: string) => ({
      ok: false as const,
      code,
      discardable,
    });

    if (meta.size === 0) return refuse('FILE_EMPTY');
    if (meta.size > L.maxFileBytes) return refuse('FILE_TOO_LARGE');
    try {
      if (args.fileId) {
        const file = await liveFile(ctx, args.fileId);
        if (!canChangeFile(caller.guest, file)) return refuse('FORBIDDEN');
        if (file.versionCount >= L.maxVersionsPerFile) {
          return refuse('TOO_MANY_VERSIONS');
        }
      } else {
        if (args.folderId) await liveChain(ctx, args.folderId);
        await assertFileNameFree(ctx, args.folderId, args.name);
      }
    } catch (err) {
      const code =
        err instanceof ConvexError ? String(err.data) : 'INVALID_FILE';
      return refuse(code);
    }
    return { ok: true, size: meta.size, sha256: meta.sha256 };
  },
});

export const attachFile = action({
  args: {
    token: v.string(),
    storageId: v.id('_storage'),
    name: v.string(),
    folderId: v.optional(v.id('cloudFolders')),
    fileId: v.optional(v.id('cloudFiles')),
  },
  returns: v.object({ fileId: v.id('cloudFiles'), version: v.number() }),
  handler: async (
    ctx,
    args,
  ): Promise<{ fileId: Id<'cloudFiles'>; version: number }> => {
    const name = cleanCloudName(args.name);
    const check: UploadCheck = await ctx.runQuery(
      internal.cloudFiles.uploadContext,
      {
        token: args.token,
        storageId: args.storageId,
        name,
        ...(args.folderId ? { folderId: args.folderId } : {}),
        ...(args.fileId ? { fileId: args.fileId } : {}),
        now: Date.now(),
      },
    );
    if (!check.ok) {
      if (check.discardable) await ctx.storage.delete(args.storageId);
      throw new ConvexError(check.code);
    }

    // THE CONTENT, not the label: the first bytes must carry the signature of
    // the format the extension announces. Only the start is read, so a 50 MB
    // file never sits in the action's memory.
    const blob = await ctx.storage.get(args.storageId);
    if (!blob) throw new ConvexError('INVALID_FILE');
    const head = new Uint8Array(
      await blob.slice(0, CLOUD_HEADER_BYTES).arrayBuffer(),
    );
    const bytes =
      check.size > CLOUD_HEADER_BYTES ? trimPartialUtf8(head) : head;
    const verdict = name
      ? checkFileContent(name, bytes)
      : ({ ok: false, code: 'FILE_TYPE_NOT_ALLOWED' } as const);
    if (!verdict.ok) {
      await ctx.storage.delete(args.storageId);
      throw new ConvexError(verdict.code);
    }

    try {
      return await ctx.runMutation(internal.cloudFiles.recordFile, {
        token: args.token,
        storageId: args.storageId,
        name,
        ...(args.folderId ? { folderId: args.folderId } : {}),
        ...(args.fileId ? { fileId: args.fileId } : {}),
        contentType: verdict.contentType,
        size: check.size,
        sha256: check.sha256,
      });
    } catch (err) {
      // Refused at write time (session ended, name taken in the meantime): the
      // blob is attached to nothing, and it is fresh — it goes.
      await ctx.storage.delete(args.storageId);
      throw err;
    }
  },
});

export const recordFile = internalMutation({
  args: {
    token: v.string(),
    storageId: v.id('_storage'),
    name: v.string(),
    folderId: v.optional(v.id('cloudFolders')),
    fileId: v.optional(v.id('cloudFiles')),
    contentType: v.string(),
    size: v.number(),
    sha256: v.string(),
  },
  returns: v.object({ fileId: v.id('cloudFiles'), version: v.number() }),
  handler: async (ctx, args) => {
    const caller = await requireCloudGuest(ctx, args.token, 'contributor');
    const used = await ctx.db
      .query('cloudFileVersions')
      .withIndex('by_storage', (q) => q.eq('storageId', args.storageId))
      .first();
    if (used) throw new ConvexError('INVALID_FILE');

    const now = Date.now();
    let fileId: Id<'cloudFiles'>;
    let version: number;
    let label: string;
    if (args.fileId) {
      const file = await liveFile(ctx, args.fileId);
      if (!canChangeFile(caller.guest, file)) {
        throw new ConvexError('FORBIDDEN');
      }
      if (file.versionCount >= L.maxVersionsPerFile) {
        throw new ConvexError('TOO_MANY_VERSIONS');
      }
      fileId = file._id;
      version = file.currentVersion + 1;
      label = file.name;
      await ctx.db.patch(file._id, {
        currentVersion: version,
        versionCount: file.versionCount + 1,
        latestSize: args.size,
        latestContentType: args.contentType,
        updatedAt: now,
      });
    } else {
      if (args.folderId) await liveChain(ctx, args.folderId);
      await assertFileNameFree(ctx, args.folderId, args.name);
      version = 1;
      label = args.name;
      fileId = await ctx.db.insert('cloudFiles', {
        ...(args.folderId ? { folderId: args.folderId } : {}),
        name: args.name,
        currentVersion: 1,
        versionCount: 1,
        latestSize: args.size,
        latestContentType: args.contentType,
        createdBy: caller.guest._id,
        createdAt: now,
        updatedAt: now,
      });
    }
    await ctx.db.insert('cloudFileVersions', {
      fileId,
      version,
      storageId: args.storageId,
      size: args.size,
      contentType: args.contentType,
      sha256: args.sha256,
      uploadedBy: caller.guest._id,
      createdAt: now,
    });
    await recordCloud(ctx, {
      action: version === 1 ? 'file_uploaded' : 'file_version_uploaded',
      ...actor(caller),
      targetKind: 'file',
      targetId: fileId,
      targetLabel: label,
      fileId,
      version,
    });
    return { fileId, version };
  },
});

// --- Documents: rename, move, delete, restore ------------------------------

export const renameFile = mutation({
  args: { token: v.string(), fileId: v.id('cloudFiles'), name: v.string() },
  returns: v.null(),
  handler: async (ctx, { token, fileId, name }) => {
    const caller = await requireCloudGuest(ctx, token, 'manager');
    const file = await liveFile(ctx, fileId);
    const clean = cleanCloudName(name);
    // The extension stays: it is what the format check was made on.
    if (!clean || extensionOf(clean) !== extensionOf(file.name)) {
      throw new ConvexError('INVALID_NAME');
    }
    await assertFileNameFree(ctx, file.folderId, clean, fileId);
    await ctx.db.patch(fileId, { name: clean });
    await recordCloud(ctx, {
      action: 'file_renamed',
      ...actor(caller),
      targetKind: 'file',
      targetId: fileId,
      targetLabel: clean,
      fileId,
      detail: file.name,
    });
    return null;
  },
});

export const moveFile = mutation({
  args: {
    token: v.string(),
    fileId: v.id('cloudFiles'),
    folderId: v.optional(v.id('cloudFolders')),
  },
  returns: v.null(),
  handler: async (ctx, { token, fileId, folderId }) => {
    const caller = await requireCloudGuest(ctx, token, 'manager');
    const file = await liveFile(ctx, fileId);
    if (folderId) await liveChain(ctx, folderId);
    await assertFileNameFree(ctx, folderId, file.name, fileId);
    await ctx.db.patch(fileId, { folderId });
    await recordCloud(ctx, {
      action: 'file_moved',
      ...actor(caller),
      targetKind: 'file',
      targetId: fileId,
      targetLabel: file.name,
      fileId,
    });
    return null;
  },
});

export const deleteFile = mutation({
  args: { token: v.string(), fileId: v.id('cloudFiles') },
  returns: v.null(),
  handler: async (ctx, { token, fileId }) => {
    const caller = await requireCloudGuest(ctx, token, 'contributor');
    const file = await liveFile(ctx, fileId);
    // A contributor takes down their own uploads; a manager, anyone's.
    if (!canChangeFile(caller.guest, file)) {
      throw new ConvexError('FORBIDDEN');
    }
    await ctx.db.patch(fileId, {
      deletedAt: Date.now(),
      deletedBy: caller.guest._id,
    });
    await recordCloud(ctx, {
      action: 'file_deleted',
      ...actor(caller),
      targetKind: 'file',
      targetId: fileId,
      targetLabel: file.name,
      fileId,
    });
    return null;
  },
});

export const restoreFile = mutation({
  args: { token: v.string(), fileId: v.id('cloudFiles') },
  returns: v.null(),
  handler: async (ctx, { token, fileId }) => {
    const caller = await requireCloudGuest(ctx, token, 'manager');
    const file = await ctx.db.get(fileId);
    if (!file || file.deletedAt === undefined) {
      throw new ConvexError('NOT_FOUND');
    }
    if (file.folderId) {
      try {
        await liveChain(ctx, file.folderId);
      } catch {
        throw new ConvexError('INVALID_RESTORE');
      }
    }
    await assertFileNameFree(ctx, file.folderId, file.name);
    await ctx.db.patch(fileId, { deletedAt: undefined, deletedBy: undefined });
    await recordCloud(ctx, {
      action: 'file_restored',
      ...actor(caller),
      targetKind: 'file',
      targetId: fileId,
      targetLabel: file.name,
      fileId,
    });
    return null;
  },
});

export const listTrash = query({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    await requireCloudGuest(ctx, token, 'manager');
    const folders = await ctx.db
      .query('cloudFolders')
      .withIndex('by_deletedAt', (q) => q.gt('deletedAt', 0))
      .order('desc')
      .take(200);
    const files = await ctx.db
      .query('cloudFiles')
      .withIndex('by_deletedAt', (q) => q.gt('deletedAt', 0))
      .order('desc')
      .take(200);
    const emails = await emailsOf(ctx, [
      ...folders.flatMap((f) => (f.deletedBy ? [f.deletedBy] : [])),
      ...files.flatMap((f) => (f.deletedBy ? [f.deletedBy] : [])),
    ]);
    return {
      folders: folders.map((f) => ({
        _id: f._id,
        name: f.name,
        deletedAt: f.deletedAt!,
        deletedBy: f.deletedBy ? (emails.get(f.deletedBy) ?? '') : '',
      })),
      files: files.map((f) => ({
        _id: f._id,
        name: f.name,
        deletedAt: f.deletedAt!,
        deletedBy: f.deletedBy ? (emails.get(f.deletedBy) ?? '') : '',
      })),
    };
  },
});
