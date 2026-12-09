// @vitest-environment edge-runtime
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { convexTest } from 'convex-test';
import { readFileSync, readdirSync } from 'node:fs';
import schema from './schema';
import { api } from './_generated/api';
import type { Id } from './_generated/dataModel';
import { CLOUD_LIMITS, trimPartialUtf8, type CloudRole } from './lib/cloud';

// CLOUD SPACE — FOLDERS, DOCUMENTS, VERSIONS, DOWNLOADS (convex/cloudFiles.ts).
//
// What these tests pin: who may do what (reader / contributor / manager), that
// a file is accepted for what its BYTES are and not for its label, that an
// upload adds a version and never replaces one, that a deletion is a trash and
// not an erasure, that nothing reaches a stored file without a live session,
// and that every opening and download leaves a journal line.

const modules = import.meta.glob([
  './**/*.ts',
  './**/*.js',
  '!./**/*.test.ts',
  '!./**/*.d.ts',
  '!./auth.ts',
  '!./auth.config.ts',
  '!./http.ts',
]);

const drains: (() => Promise<void>)[] = [];
function newConvexTest() {
  const t = convexTest(schema, modules);
  drains.push(() => t.finishAllScheduledFunctions(vi.runAllTimers));
  return t;
}
beforeEach(() => {
  vi.stubEnv('AUTH_DEV_OTP', 'true');
});
afterEach(async () => {
  vi.unstubAllEnvs();
  vi.useFakeTimers();
  try {
    for (const drain of drains.splice(0)) await drain();
  } finally {
    vi.useRealTimers();
  }
});

type T = ReturnType<typeof newConvexTest>;

async function guestToken(
  t: T,
  email: string,
  role: CloudRole,
): Promise<string> {
  await t.run(async (ctx) => {
    const admin = await ctx.db.insert('users', {
      email: `admin-${email}`,
      role: 'admin',
    });
    await ctx.db.insert('cloudGuests', {
      email,
      role,
      addedBy: admin,
      addedAt: Date.now(),
    });
  });
  await t.mutation(api.cloudAccess.requestCode, { email });
  const row = (
    await t.run((ctx) =>
      ctx.db
        .query('devOtpCodes')
        .withIndex('by_email', (q) => q.eq('email', email))
        .collect(),
    )
  ).at(-1)!;
  const { token } = await t.action(api.cloudAccess.verifyCode, {
    email,
    code: row.code,
  });
  return token;
}

const PDF = new TextEncoder().encode('%PDF-1.4 fictitious document');
const PDF_V2 = new TextEncoder().encode('%PDF-1.7 second state');

async function stored(t: T, bytes: Uint8Array): Promise<Id<'_storage'>> {
  return await t.run((ctx) => ctx.storage.store(new Blob([bytes as BlobPart])));
}

async function upload(
  t: T,
  token: string,
  name: string,
  bytes: Uint8Array = PDF,
  extra: { folderId?: Id<'cloudFolders'>; fileId?: Id<'cloudFiles'> } = {},
) {
  const storageId = await stored(t, bytes);
  return await t.action(api.cloudFiles.attachFile, {
    token,
    storageId,
    name,
    ...extra,
  });
}

async function world() {
  const t = newConvexTest();
  const reader = await guestToken(t, 'reader@example.test', 'reader');
  const writer = await guestToken(t, 'writer@example.test', 'contributor');
  const boss = await guestToken(t, 'boss@example.test', 'manager');
  return { t, reader, writer, boss };
}

describe('the door', () => {
  it('refuses every function without a live session', async () => {
    const { t, writer } = await world();
    const fake = 'f'.repeat(64);
    await expect(
      t.query(api.cloudFiles.listFolder, { token: fake }),
    ).rejects.toThrow(/UNAUTHENTICATED/);
    await expect(
      t.mutation(api.cloudFiles.createFolder, { token: fake, name: 'x' }),
    ).rejects.toThrow(/UNAUTHENTICATED/);
    await expect(
      t.mutation(api.cloudFiles.generateUploadUrl, { token: fake }),
    ).rejects.toThrow(/UNAUTHENTICATED/);
    const { fileId } = await upload(t, writer, 'a.pdf');
    await expect(
      t.mutation(api.cloudFiles.requestDownload, {
        token: fake,
        fileId,
        kind: 'download',
      }),
    ).rejects.toThrow(/UNAUTHENTICATED/);
    await expect(
      t.query(api.cloudFiles.fileHistory, { token: fake, fileId }),
    ).rejects.toThrow(/UNAUTHENTICATED/);
  });
});

describe('roles', () => {
  it('lets a reader read and download, and nothing else', async () => {
    const { t, reader, writer } = await world();
    const { fileId } = await upload(t, writer, 'a.pdf');
    const listing = await t.query(api.cloudFiles.listFolder, {
      token: reader,
    });
    expect(listing.files.map((f) => f.name)).toEqual(['a.pdf']);
    const url = await t.mutation(api.cloudFiles.requestDownload, {
      token: reader,
      fileId,
      kind: 'download',
    });
    expect(url).toBeTypeOf('string');

    await expect(
      t.mutation(api.cloudFiles.createFolder, { token: reader, name: 'x' }),
    ).rejects.toThrow(/FORBIDDEN/);
    await expect(
      t.mutation(api.cloudFiles.generateUploadUrl, { token: reader }),
    ).rejects.toThrow(/FORBIDDEN/);
    await expect(
      t.mutation(api.cloudFiles.deleteFile, { token: reader, fileId }),
    ).rejects.toThrow(/FORBIDDEN/);
  });

  it('lets a contributor upload, and delete only their own uploads', async () => {
    const { t, writer, boss } = await world();
    const other = await guestToken(t, 'other@example.test', 'contributor');
    const mine = await upload(t, writer, 'mine.pdf');
    const theirs = await upload(t, other, 'theirs.pdf');
    await expect(
      t.mutation(api.cloudFiles.deleteFile, {
        token: writer,
        fileId: theirs.fileId,
      }),
    ).rejects.toThrow(/FORBIDDEN/);
    await t.mutation(api.cloudFiles.deleteFile, {
      token: writer,
      fileId: mine.fileId,
    });
    await t.mutation(api.cloudFiles.deleteFile, {
      token: boss,
      fileId: theirs.fileId,
    });
  });

  // QA SEC-004: a contributor replaced the current content of a file another
  // guest uploaded. Versioning follows the deletion rule: own files only,
  // a manager any file.
  it('lets a contributor add a version only to their own uploads', async () => {
    const { t, writer, boss } = await world();
    const other = await guestToken(t, 'other@example.test', 'contributor');
    const theirs = await upload(t, other, 'theirs.pdf');
    const mine = await upload(t, writer, 'mine.pdf');

    await expect(
      upload(t, writer, 'theirs.pdf', PDF_V2, { fileId: theirs.fileId }),
    ).rejects.toThrow(/FORBIDDEN/);
    const file = await t.run((ctx) => ctx.db.get(theirs.fileId));
    expect(file?.currentVersion).toBe(1);

    await expect(
      upload(t, writer, 'mine.pdf', PDF_V2, { fileId: mine.fileId }),
    ).resolves.toMatchObject({ version: 2 });
    await expect(
      upload(t, boss, 'theirs.pdf', PDF_V2, { fileId: theirs.fileId }),
    ).resolves.toMatchObject({ version: 2 });

    const listing = await t.query(api.cloudFiles.listFolder, { token: writer });
    expect(
      Object.fromEntries(listing.files.map((f) => [f.name, f.canVersion])),
    ).toEqual({ 'mine.pdf': true, 'theirs.pdf': false });
  });

  it('keeps renaming, moving, restoring and the trash for managers', async () => {
    const { t, writer, boss } = await world();
    const { fileId } = await upload(t, writer, 'a.pdf');
    const folderId = await t.mutation(api.cloudFiles.createFolder, {
      token: writer,
      name: 'Dossier',
    });
    await expect(
      t.mutation(api.cloudFiles.renameFile, {
        token: writer,
        fileId,
        name: 'b.pdf',
      }),
    ).rejects.toThrow(/FORBIDDEN/);
    await expect(
      t.mutation(api.cloudFiles.moveFile, {
        token: writer,
        fileId,
        folderId,
      }),
    ).rejects.toThrow(/FORBIDDEN/);
    await expect(
      t.mutation(api.cloudFiles.renameFolder, {
        token: writer,
        folderId,
        name: 'Autre',
      }),
    ).rejects.toThrow(/FORBIDDEN/);
    await expect(
      t.query(api.cloudFiles.listTrash, { token: writer }),
    ).rejects.toThrow(/FORBIDDEN/);

    await t.mutation(api.cloudFiles.renameFile, {
      token: boss,
      fileId,
      name: 'b.pdf',
    });
    await t.mutation(api.cloudFiles.moveFile, {
      token: boss,
      fileId,
      folderId,
    });
    const inside = await t.query(api.cloudFiles.listFolder, {
      token: boss,
      folderId,
    });
    expect(inside.files.map((f) => f.name)).toEqual(['b.pdf']);
  });
});

describe('uploading', () => {
  it('accepts a file for what its bytes are, and records its type from the bytes', async () => {
    const { t, writer } = await world();
    const { fileId, version } = await upload(t, writer, 'rapport.pdf');
    expect(version).toBe(1);
    const row = await t.run((ctx) => ctx.db.get(fileId));
    expect(row).toMatchObject({
      name: 'rapport.pdf',
      latestContentType: 'application/pdf',
      currentVersion: 1,
    });
  });

  it('refuses a file whose bytes do not match its label, and deletes the blob', async () => {
    const { t, writer } = await world();
    const exe = new TextEncoder().encode('MZ\x90\x00 not a pdf at all');
    const storageId = await stored(t, exe);
    await expect(
      t.action(api.cloudFiles.attachFile, {
        token: writer,
        storageId,
        name: 'invoice.pdf',
      }),
    ).rejects.toThrow(/FILE_CONTENT_MISMATCH/);
    expect(await t.run((ctx) => ctx.db.system.get(storageId))).toBeNull();
    expect(await t.run((ctx) => ctx.db.query('cloudFiles').collect())).toEqual(
      [],
    );
  });

  it.each(['run.exe', 'bundle.zip', 'noextension'])(
    'refuses %s by its extension',
    async (name) => {
      const { t, writer } = await world();
      await expect(upload(t, writer, name)).rejects.toThrow(
        /FILE_TYPE_NOT_ALLOWED/,
      );
    },
  );

  it('refuses an empty file and a file over the limit', async () => {
    const { t, writer } = await world();
    const empty = await stored(t, new Uint8Array());
    await expect(
      t.action(api.cloudFiles.attachFile, {
        token: writer,
        storageId: empty,
        name: 'a.pdf',
      }),
    ).rejects.toThrow(/FILE_EMPTY/);
    // The limit is checked on the stored size, never on what the browser says.
    const bigBytes = new Uint8Array(CLOUD_LIMITS.maxFileBytes + 1);
    bigBytes.set(PDF);
    const big = await stored(t, bigBytes);
    await expect(
      t.action(api.cloudFiles.attachFile, {
        token: writer,
        storageId: big,
        name: 'a.pdf',
      }),
    ).rejects.toThrow(/FILE_TOO_LARGE/);
    expect(await t.run((ctx) => ctx.db.system.get(big))).toBeNull();
  });

  it('adds a version and never replaces one', async () => {
    const { t, writer, reader } = await world();
    const first = await upload(t, writer, 'a.pdf');
    const second = await upload(t, writer, 'a.pdf', PDF_V2, {
      fileId: first.fileId,
    });
    expect(second).toEqual({ fileId: first.fileId, version: 2 });
    const history = await t.query(api.cloudFiles.fileHistory, {
      token: reader,
      fileId: first.fileId,
    });
    expect(history.versions.map((v) => v.version)).toEqual([2, 1]);
    // The first version is still readable.
    expect(
      await t.mutation(api.cloudFiles.requestDownload, {
        token: reader,
        fileId: first.fileId,
        version: 1,
        kind: 'download',
      }),
    ).toBeTypeOf('string');
  });

  it('refuses a second document with the same name in a folder', async () => {
    const { t, writer } = await world();
    await upload(t, writer, 'a.pdf');
    await expect(upload(t, writer, 'A.PDF')).rejects.toThrow(/NAME_TAKEN/);
  });

  it('cleans the name (no path, no control characters)', async () => {
    const { t, writer } = await world();
    const { fileId } = await upload(t, writer, '../../etc/pass\u0000wd.txt');
    const row = await t.run((ctx) => ctx.db.get(fileId));
    expect(row?.name).toBe('etcpasswd.txt');
  });

  it('does not let one blob be attached twice', async () => {
    const { t, writer } = await world();
    const storageId = await stored(t, PDF);
    await t.action(api.cloudFiles.attachFile, {
      token: writer,
      storageId,
      name: 'a.pdf',
    });
    await expect(
      t.action(api.cloudFiles.attachFile, {
        token: writer,
        storageId,
        name: 'b.pdf',
      }),
    ).rejects.toThrow(/INVALID_FILE/);
  });
});

describe('folders', () => {
  it('nests, lists the path, and stops at the depth limit', async () => {
    const { t, writer } = await world();
    let parentId: Id<'cloudFolders'> | undefined;
    for (let i = 1; i <= CLOUD_LIMITS.maxFolderDepth; i++) {
      parentId = await t.mutation(api.cloudFiles.createFolder, {
        token: writer,
        name: `n${i}`,
        ...(parentId ? { parentId } : {}),
      });
    }
    await expect(
      t.mutation(api.cloudFiles.createFolder, {
        token: writer,
        name: 'too-deep',
        parentId,
      }),
    ).rejects.toThrow(/TOO_DEEP/);
    const listing = await t.query(api.cloudFiles.listFolder, {
      token: writer,
      folderId: parentId,
    });
    expect(listing.path).toHaveLength(CLOUD_LIMITS.maxFolderDepth);
  });

  it('refuses a duplicate folder name among siblings', async () => {
    const { t, writer } = await world();
    await t.mutation(api.cloudFiles.createFolder, {
      token: writer,
      name: 'Juridique',
    });
    await expect(
      t.mutation(api.cloudFiles.createFolder, {
        token: writer,
        name: 'juridique',
      }),
    ).rejects.toThrow(/NAME_TAKEN/);
  });

  it('refuses to move a folder into itself or one of its own descendants', async () => {
    const { t, writer, boss } = await world();
    const a = await t.mutation(api.cloudFiles.createFolder, {
      token: writer,
      name: 'A',
    });
    const b = await t.mutation(api.cloudFiles.createFolder, {
      token: writer,
      name: 'B',
      parentId: a,
    });
    await expect(
      t.mutation(api.cloudFiles.moveFolder, {
        token: boss,
        folderId: a,
        parentId: b,
      }),
    ).rejects.toThrow(/INVALID_MOVE/);
    await expect(
      t.mutation(api.cloudFiles.moveFolder, {
        token: boss,
        folderId: a,
        parentId: a,
      }),
    ).rejects.toThrow(/INVALID_MOVE/);
  });
});

describe('the trash', () => {
  it('hides a deleted document from guests, keeps it for managers, and restores it', async () => {
    const { t, reader, writer, boss } = await world();
    const { fileId } = await upload(t, writer, 'a.pdf');
    await t.mutation(api.cloudFiles.deleteFile, { token: writer, fileId });

    expect(
      (await t.query(api.cloudFiles.listFolder, { token: reader })).files,
    ).toEqual([]);
    await expect(
      t.mutation(api.cloudFiles.requestDownload, {
        token: reader,
        fileId,
        kind: 'download',
      }),
    ).rejects.toThrow(/NOT_FOUND/);
    const trash = await t.query(api.cloudFiles.listTrash, { token: boss });
    expect(trash.files.map((f) => f.name)).toEqual(['a.pdf']);
    // Nothing was erased.
    expect(
      await t.run((ctx) => ctx.db.query('cloudFileVersions').collect()),
    ).toHaveLength(1);

    await t.mutation(api.cloudFiles.restoreFile, { token: boss, fileId });
    expect(
      (await t.query(api.cloudFiles.listFolder, { token: reader })).files,
    ).toHaveLength(1);
  });

  it('hides everything under a deleted folder, then brings it back with the folder', async () => {
    const { t, reader, writer, boss } = await world();
    const folderId = await t.mutation(api.cloudFiles.createFolder, {
      token: writer,
      name: 'Secret',
    });
    const { fileId } = await upload(t, writer, 'a.pdf', PDF, { folderId });
    await t.mutation(api.cloudFiles.deleteFolder, { token: boss, folderId });

    await expect(
      t.query(api.cloudFiles.listFolder, { token: reader, folderId }),
    ).rejects.toThrow(/NOT_FOUND/);
    await expect(
      t.mutation(api.cloudFiles.requestDownload, {
        token: reader,
        fileId,
        kind: 'open',
      }),
    ).rejects.toThrow(/NOT_FOUND/);
    await expect(upload(t, writer, 'b.pdf', PDF, { folderId })).rejects.toThrow(
      /NOT_FOUND/,
    );

    await t.mutation(api.cloudFiles.restoreFolder, { token: boss, folderId });
    expect(
      (await t.query(api.cloudFiles.listFolder, { token: reader, folderId }))
        .files,
    ).toHaveLength(1);
  });
});

describe('traceability', () => {
  it('writes a journal line for each opening, download, upload, and deletion', async () => {
    const { t, reader, writer, boss } = await world();
    const { fileId } = await upload(t, writer, 'a.pdf');
    await upload(t, writer, 'a.pdf', PDF_V2, { fileId });
    await t.mutation(api.cloudFiles.requestDownload, {
      token: reader,
      fileId,
      kind: 'open',
    });
    await t.mutation(api.cloudFiles.requestDownload, {
      token: reader,
      fileId,
      version: 1,
      kind: 'download',
    });
    await t.mutation(api.cloudFiles.deleteFile, { token: boss, fileId });

    const lines = (
      await t.run((ctx) =>
        ctx.db
          .query('cloudJournal')
          .withIndex('by_file_and_at', (q) => q.eq('fileId', fileId))
          .collect(),
      )
    ).map((l) => [l.action, l.actorEmail, l.version]);
    expect(lines).toEqual([
      ['file_uploaded', 'writer@example.test', 1],
      ['file_version_uploaded', 'writer@example.test', 2],
      ['file_opened', 'reader@example.test', 2],
      ['file_downloaded', 'reader@example.test', 1],
      ['file_deleted', 'boss@example.test', undefined],
    ]);
  });

  it('shows a document history to any guest, with who and when', async () => {
    const { t, reader, writer } = await world();
    const { fileId } = await upload(t, writer, 'a.pdf');
    const history = await t.query(api.cloudFiles.fileHistory, {
      token: reader,
      fileId,
    });
    expect(history.file.name).toBe('a.pdf');
    expect(history.versions[0]).toMatchObject({
      version: 1,
      uploadedBy: 'writer@example.test',
    });
    expect(history.lines[0]).toMatchObject({
      action: 'file_uploaded',
      actorEmail: 'writer@example.test',
    });
  });

  it('lists the history newest first', async () => {
    const { t, reader, writer } = await world();
    const { fileId } = await upload(t, writer, 'a.pdf');
    await upload(t, writer, 'a.pdf', PDF_V2, { fileId });
    const { lines } = await t.query(api.cloudFiles.fileHistory, {
      token: reader,
      fileId,
    });
    expect(lines.map((l) => l.action)).toEqual([
      'file_version_uploaded',
      'file_uploaded',
    ]);
  });

  it('never exposes a storage id to a guest', async () => {
    const { t, reader, writer } = await world();
    const { fileId } = await upload(t, writer, 'a.pdf');
    const out = JSON.stringify([
      await t.query(api.cloudFiles.listFolder, { token: reader }),
      await t.query(api.cloudFiles.fileHistory, { token: reader, fileId }),
    ]);
    const storageIds = (
      await t.run((ctx) => ctx.db.query('cloudFileVersions').collect())
    ).map((v) => v.storageId);
    for (const id of storageIds) expect(out).not.toContain(id);
  });

  it('is append-only: no code path edits or deletes a journal line', () => {
    const dir = new URL('.', import.meta.url);
    const offenders: string[] = [];
    for (const name of readdirSync(dir)) {
      if (!name.endsWith('.ts') || name.endsWith('.test.ts')) continue;
      const src = readFileSync(new URL(name, dir), 'utf8');
      if (!src.includes('cloudJournal')) continue;
      // `cloudJournal` rows are only ever inserted, through `recordCloud`.
      if (/db\.(patch|replace|delete)\([^)]*[Jj]ournal/.test(src)) {
        offenders.push(name);
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe('trimPartialUtf8', () => {
  it('drops a character cut by the end of the read, and only that', () => {
    const e = new TextEncoder().encode('é'); // 2 bytes
    expect(trimPartialUtf8(new Uint8Array([0x61, e[0]]))).toEqual(
      new Uint8Array([0x61]),
    );
    expect(trimPartialUtf8(new Uint8Array([0x61, e[0], e[1]]))).toEqual(
      new Uint8Array([0x61, e[0], e[1]]),
    );
    const euro = new TextEncoder().encode('€'); // 3 bytes
    expect(trimPartialUtf8(new Uint8Array([0x61, euro[0], euro[1]]))).toEqual(
      new Uint8Array([0x61]),
    );
  });
});
