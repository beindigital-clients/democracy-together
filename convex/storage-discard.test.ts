// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { afterEach, describe, expect, it, vi } from 'vitest';
import { convexTest, type TestConvex } from 'convex-test';
import schema from './schema';
import { internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import {
  assertFreshUpload,
  DISCARD_WINDOW_MS,
  discardFreshUpload,
  isFreshUpload,
} from './lib/storageDiscard';

const modules = import.meta.glob([
  './**/*.ts',
  './**/*.js',
  '!./**/*.test.ts',
  '!./**/*.d.ts',
  '!./auth.ts',
  '!./auth.config.ts',
  '!./http.ts',
]);

type T = TestConvex<typeof schema>;
// `storage.get` returns a Blob, which a `t.run` result cannot carry back.
const gone = (t: T, id: Id<'_storage'>) =>
  t.run(async (ctx) => (await ctx.storage.get(id)) === null);

// A storage id is not a secret: public PDFs, logos and reports expose theirs
// in their URL. A refused upload may only delete a blob uploaded a moment ago,
// never an older file the caller merely knows the id of.
describe('discard of a refused upload', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('deletes a blob uploaded a moment ago', async () => {
    const t = convexTest(schema, modules);
    const id = await t.run((ctx) => ctx.storage.store(new Blob(['x'])));
    const deleted = await t.run((ctx) => discardFreshUpload(ctx, id));
    expect(deleted).toBe(true);
    expect(await gone(t, id)).toBe(true);
  });

  it('keeps a blob older than the window', async () => {
    const t = convexTest(schema, modules);
    const id = await t.run((ctx) => ctx.storage.store(new Blob(['x'])));
    const later = Date.now() + DISCARD_WINDOW_MS + 1000;
    const deleted = await t.run((ctx) => discardFreshUpload(ctx, id, later));
    expect(deleted).toBe(false);
    expect(await gone(t, id)).toBe(false);
  });

  it('does nothing for a blob that is already gone', async () => {
    const t = convexTest(schema, modules);
    const id = await t.run((ctx) => ctx.storage.store(new Blob(['x'])));
    await t.run((ctx) => ctx.storage.delete(id));
    expect(await t.run((ctx) => discardFreshUpload(ctx, id))).toBe(false);
  });

  it.each([
    ['orgAdmin.discardFile', 'fileId'],
    ['projectCalls.discardUpload', 'storageId'],
  ] as const)('%s leaves an old public file alone', async (name, field) => {
    const t = convexTest(schema, modules);
    const id = await t.run((ctx) => ctx.storage.store(new Blob(['x'])));
    const call = (): Promise<null> =>
      name === 'orgAdmin.discardFile'
        ? t.mutation(internal.orgAdmin.discardFile, { [field]: id })
        : t.mutation(internal.projectCalls.discardUpload, {
            [field]: id,
          });

    // Fresh blob: removed.
    await call();
    expect(await gone(t, id)).toBe(true);

    // Old blob: kept, whatever the caller asks.
    vi.useFakeTimers({ toFake: ['Date'] });
    const old = await t.run((ctx) => ctx.storage.store(new Blob(['y'])));
    vi.setSystemTime(Date.now() + DISCARD_WINDOW_MS + 1000);
    await (name === 'orgAdmin.discardFile'
      ? t.mutation(internal.orgAdmin.discardFile, { fileId: old })
      : t.mutation(internal.projectCalls.discardUpload, { storageId: old }));
    expect(await gone(t, old)).toBe(false);
  });

  it('only a fresh blob may be attached', async () => {
    const t = convexTest(schema, modules);
    const id = await t.run((ctx) => ctx.storage.store(new Blob(['x'])));
    const later = Date.now() + DISCARD_WINDOW_MS + 1000;
    expect(await t.run((ctx) => isFreshUpload(ctx, id))).toBe(true);
    expect(await t.run((ctx) => isFreshUpload(ctx, id, later))).toBe(false);
    await t.run((ctx) => assertFreshUpload(ctx, id));
    await expect(
      t.run((ctx) => assertFreshUpload(ctx, id, later)),
    ).rejects.toMatchObject({ data: 'INVALID_FILE' });
  });
});
