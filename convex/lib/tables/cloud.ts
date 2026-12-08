import { defineTable } from 'convex/server';
import { v } from 'convex/values';

// Tables of the CLOUD SPACE (convex/cloud*.ts, GLOSSARY.md).
//
// The cloud space has its own people (guests) and its own sessions: a guest has
// no row in `users`, so no rank and no door of the site opens for them. The
// admins who keep the guest list are site accounts (`users`), referenced only
// by `addedBy` / `userId`.

export const cloudRole = v.union(
  v.literal('reader'),
  v.literal('contributor'),
  v.literal('manager'),
);

export const cloudJournalAction = v.union(
  v.literal('code_requested'),
  v.literal('sign_in'),
  v.literal('sign_in_failed'),
  v.literal('sign_out'),
  v.literal('guest_added'),
  v.literal('guest_role_changed'),
  v.literal('guest_removed'),
  v.literal('folder_created'),
  v.literal('folder_renamed'),
  v.literal('folder_moved'),
  v.literal('folder_deleted'),
  v.literal('folder_restored'),
  v.literal('file_uploaded'),
  v.literal('file_version_uploaded'),
  v.literal('file_opened'),
  v.literal('file_downloaded'),
  v.literal('file_renamed'),
  v.literal('file_moved'),
  v.literal('file_deleted'),
  v.literal('file_restored'),
);

export const cloudTables = {
  // THE GUEST LIST. A removed guest keeps their row (`removedAt`): the journal
  // lines they wrote still point at it, and adding the same address again
  // reopens the row instead of creating a second one.
  cloudGuests: defineTable({
    // Normalized address (lib/cloud.ts `parseCloudEmail`).
    email: v.string(),
    role: cloudRole,
    addedBy: v.id('users'),
    addedAt: v.number(),
    removedAt: v.optional(v.number()),
    lastSignInAt: v.optional(v.number()),
  }).index('by_email', ['email']),

  // PENDING VERIFICATION CODE. One live code per address: asking again
  // replaces it. Only a salted hash is stored, never the code. The row is
  // deleted on success, on expiry (by the next request) and after too many
  // wrong attempts.
  cloudCodes: defineTable({
    email: v.string(),
    codeHash: v.string(),
    salt: v.string(),
    expiresAt: v.number(),
    attempts: v.number(),
    createdAt: v.number(),
  })
    .index('by_email', ['email'])
    .index('by_expiresAt', ['expiresAt']),

  // CLOUD SESSION. Only the hash of the 256-bit token is stored; the token
  // itself lives in the guest's browser. Ended by expiry, sign-out, or by the
  // guest's removal.
  cloudSessions: defineTable({
    guestId: v.id('cloudGuests'),
    tokenHash: v.string(),
    createdAt: v.number(),
    expiresAt: v.number(),
    revokedAt: v.optional(v.number()),
  })
    .index('by_tokenHash', ['tokenHash'])
    .index('by_guest', ['guestId'])
    .index('by_expiresAt', ['expiresAt']),

  cloudFolders: defineTable({
    // Missing = the root of the cloud space.
    parentId: v.optional(v.id('cloudFolders')),
    name: v.string(),
    // 1 for a folder at the root.
    depth: v.number(),
    createdBy: v.id('cloudGuests'),
    createdAt: v.number(),
    // In the trash while set.
    deletedAt: v.optional(v.number()),
    deletedBy: v.optional(v.id('cloudGuests')),
  })
    .index('by_parent', ['parentId'])
    .index('by_deletedAt', ['deletedAt']),

  cloudFiles: defineTable({
    folderId: v.optional(v.id('cloudFolders')),
    name: v.string(),
    currentVersion: v.number(),
    versionCount: v.number(),
    latestSize: v.number(),
    latestContentType: v.string(),
    createdBy: v.id('cloudGuests'),
    createdAt: v.number(),
    updatedAt: v.number(),
    deletedAt: v.optional(v.number()),
    deletedBy: v.optional(v.id('cloudGuests')),
  })
    .index('by_folder', ['folderId'])
    .index('by_deletedAt', ['deletedAt']),

  // One row per uploaded state of a document. Never replaced, never edited.
  cloudFileVersions: defineTable({
    fileId: v.id('cloudFiles'),
    version: v.number(),
    storageId: v.id('_storage'),
    size: v.number(),
    contentType: v.string(),
    sha256: v.string(),
    uploadedBy: v.id('cloudGuests'),
    createdAt: v.number(),
  })
    .index('by_file_and_version', ['fileId', 'version'])
    .index('by_storage', ['storageId']),

  // DOWNLOAD TICKET. A stored file never leaves through a Convex storage URL:
  // those never expire and anyone holding one can read the file, so a guest
  // removed afterwards would keep access. Instead `requestDownload` issues a
  // ticket — valid 60 seconds, usable once, tied to the session that asked —
  // and the HTTP action `/cloud/file` re-checks the session, the guest and the
  // document every time it serves bytes. Only the ticket's hash is stored.
  cloudTickets: defineTable({
    ticketHash: v.string(),
    sessionId: v.id('cloudSessions'),
    versionId: v.id('cloudFileVersions'),
    kind: v.union(v.literal('open'), v.literal('download')),
    createdAt: v.number(),
    expiresAt: v.number(),
    usedAt: v.optional(v.number()),
  })
    .index('by_ticketHash', ['ticketHash'])
    .index('by_expiresAt', ['expiresAt']),

  // THE JOURNAL. Append-only: no function updates or deletes a row, and a test
  // fails if one appears. The actor and the target are copied as text (address,
  // name at the time), so a line stays readable after a guest is removed or a
  // document is deleted for good.
  cloudJournal: defineTable({
    at: v.number(),
    action: cloudJournalAction,
    // Who did it: a guest (by address), or a site administrator, or nobody
    // yet (a code request, a failed sign-in).
    actorEmail: v.optional(v.string()),
    actorGuestId: v.optional(v.id('cloudGuests')),
    actorUserId: v.optional(v.id('users')),
    targetKind: v.union(
      v.literal('guest'),
      v.literal('folder'),
      v.literal('file'),
    ),
    targetId: v.optional(v.string()),
    targetLabel: v.optional(v.string()),
    // For the history of one document.
    fileId: v.optional(v.id('cloudFiles')),
    version: v.optional(v.number()),
    detail: v.optional(v.string()),
  })
    .index('by_at', ['at'])
    .index('by_file_and_at', ['fileId', 'at'])
    .index('by_actor_email_and_at', ['actorEmail', 'at']),
};
