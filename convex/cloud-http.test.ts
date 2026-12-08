// @vitest-environment edge-runtime
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { convexTest } from 'convex-test';
import { httpRouter } from 'convex/server';
import schema from './schema';
import { api } from './_generated/api';
import type { Id } from './_generated/dataModel';
import { serveFile } from './cloudHttp';
import { CLOUD_TICKET_TTL_MS, type CloudRole } from './lib/cloud';

// CLOUD SPACE — SERVING A DOCUMENT (convex/cloudHttp.ts).
//
// A document leaves the cloud space by one road: a ticket from
// `requestDownload`, spent at `/cloud/file`. What these tests pin: the bytes
// come out only for a fresh, unspent ticket whose session, guest and document
// are all still good AT THE MOMENT OF READING — and every refusal is the same
// bare 404.
//
// `http.ts` mounts Convex Auth and is not loaded by the tests, so the route is
// mounted on a router of its own, from the very handler `http.ts` mounts.

const router = httpRouter();
router.route({ path: '/cloud/file', method: 'GET', handler: serveFile });

const modules = {
  ...import.meta.glob([
    './**/*.ts',
    './**/*.js',
    '!./**/*.test.ts',
    '!./**/*.d.ts',
    '!./auth.ts',
    '!./auth.config.ts',
    '!./http.ts',
  ]),
  './http.ts': async () => ({ default: router }),
};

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

async function guest(t: T, email: string, role: CloudRole) {
  const guestId = await t.run(async (ctx) => {
    const admin = await ctx.db.insert('users', {
      email: `admin-${email}`,
      role: 'admin',
    });
    return await ctx.db.insert('cloudGuests', {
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
  return { guestId, token };
}

const PDF = new TextEncoder().encode('%PDF-1.4 fictitious document body');

async function setup() {
  const t = newConvexTest();
  const writer = await guest(t, 'writer@example.test', 'contributor');
  const reader = await guest(t, 'reader@example.test', 'reader');
  const storageId: Id<'_storage'> = await t.run((ctx) =>
    ctx.storage.store(new Blob([PDF as BlobPart])),
  );
  const { fileId } = await t.action(api.cloudFiles.attachFile, {
    token: writer.token,
    storageId,
    name: 'Statuts révisés.pdf',
  });
  const ticketUrl = async (kind: 'open' | 'download' = 'download') => {
    const url = await t.mutation(api.cloudFiles.requestDownload, {
      token: reader.token,
      fileId,
      kind,
    });
    // In tests the platform site address is empty: the URL is the bare path.
    return url;
  };
  return { t, writer, reader, fileId, ticketUrl };
}

describe('serving a document', () => {
  it('hands the bytes over for a fresh ticket, with safe headers', async () => {
    const { t, ticketUrl } = await setup();
    const res = await t.fetch(await ticketUrl('download'));
    expect(res.status).toBe(200);
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(PDF);
    expect(res.headers.get('Content-Type')).toBe('application/pdf');
    expect(res.headers.get('Cache-Control')).toBe('private, no-store');
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
    const disposition = res.headers.get('Content-Disposition')!;
    expect(disposition).toMatch(/^attachment; /);
    // The real name travels encoded; the fallback is plain ASCII.
    expect(disposition).toContain(
      `filename*=UTF-8''${encodeURIComponent('Statuts révisés.pdf')}`,
    );
    expect(disposition).toContain('filename="Statuts r_vis_s.pdf"');
  });

  it('serves inline when the guest asked to open', async () => {
    const { t, ticketUrl } = await setup();
    const res = await t.fetch(await ticketUrl('open'));
    expect(res.headers.get('Content-Disposition')).toMatch(/^inline; /);
  });

  it('works once: the second use of the same ticket is a 404', async () => {
    const { t, ticketUrl } = await setup();
    const url = await ticketUrl();
    expect((await t.fetch(url)).status).toBe(200);
    expect((await t.fetch(url)).status).toBe(404);
  });

  it('is valid for 60 seconds, and stores only the hash of the ticket', async () => {
    const { t, ticketUrl } = await setup();
    const url = await ticketUrl();
    const [row] = await t.run((ctx) => ctx.db.query('cloudTickets').collect());
    expect(row.expiresAt - row.createdAt).toBe(CLOUD_TICKET_TTL_MS);
    expect(CLOUD_TICKET_TTL_MS).toBe(60_000);
    const ticket = new URL(url, 'https://x.test').searchParams.get('ticket')!;
    const rows = await t.run((ctx) => ctx.db.query('cloudTickets').collect());
    expect(JSON.stringify(rows)).not.toContain(ticket);
  });

  it('refuses an expired ticket', async () => {
    const { t, ticketUrl } = await setup();
    const url = await ticketUrl();
    await t.run(async (ctx) => {
      const row = (await ctx.db.query('cloudTickets').first())!;
      await ctx.db.patch(row._id, { expiresAt: Date.now() - 1 });
    });
    expect((await t.fetch(url)).status).toBe(404);
  });

  it.each([
    ['nothing', ''],
    ['a made-up ticket', '?ticket=' + 'f'.repeat(64)],
    ['a malformed ticket', '?ticket=../../etc/passwd'],
  ])('answers 404 for %s', async (_label, query) => {
    const { t } = await setup();
    const res = await t.fetch(`/cloud/file${query}`);
    expect(res.status).toBe(404);
    expect(await res.text()).toBe('Not Found');
  });

  it('refuses once the guest has been removed, even with a fresh ticket', async () => {
    const { t, reader, ticketUrl } = await setup();
    const url = await ticketUrl();
    await t.run((ctx) =>
      ctx.db.patch(reader.guestId, { removedAt: Date.now() }),
    );
    expect((await t.fetch(url)).status).toBe(404);
  });

  it('refuses once the session has ended (sign-out)', async () => {
    const { t, reader, ticketUrl } = await setup();
    const url = await ticketUrl();
    await t.mutation(api.cloudAccess.signOut, { token: reader.token });
    expect((await t.fetch(url)).status).toBe(404);
  });

  it('refuses once the document is in the trash', async () => {
    const { t, writer, fileId, ticketUrl } = await setup();
    const url = await ticketUrl();
    await t.mutation(api.cloudFiles.deleteFile, {
      token: writer.token,
      fileId,
    });
    expect((await t.fetch(url)).status).toBe(404);
  });

  it('never gives a Convex storage address', async () => {
    const { ticketUrl } = await setup();
    const url = await ticketUrl();
    expect(url).toMatch(/\/cloud\/file\?ticket=[0-9a-f]{64}$/);
    expect(url).not.toMatch(/\/api\/storage\//);
  });
});
