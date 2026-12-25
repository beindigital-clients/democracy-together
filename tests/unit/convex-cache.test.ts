import { describe, it, expect, vi, beforeEach } from 'vitest';
import { api } from '@convex/_generated/api';

// PUBLIC CONVEX READS GO THROUGH THE DATA CACHE (cost incident, Dec 2026).
//
// `fetchQuery` from `convex/nextjs` sets `cache: 'no-store'` on its request:
// during a render, that opts the whole route out of static generation. A page
// that reads Convex that way can never be served by the CDN, whatever
// `revalidate` it declares. `fetchPublicQuery` reads with a plain
// `ConvexHttpClient` (no token: public data only) inside `unstable_cache`, so
// the page stays prerenderable and the backend is asked once per window rather
// than once per visit.

type CacheCall = { keyParts: string[]; options: Record<string, unknown> };
const cacheCalls: CacheCall[] = [];
const queryMock = vi.fn();
const setAuthMock = vi.fn();

vi.mock('next/cache', () => ({
  unstable_cache: (
    fn: () => Promise<unknown>,
    keyParts: string[],
    options: Record<string, unknown>,
  ) => {
    cacheCalls.push({ keyParts, options });
    return fn;
  },
}));

vi.mock('convex/browser', () => ({
  ConvexHttpClient: class {
    query = queryMock;
    setAuth = setAuthMock;
  },
}));

import { fetchPublicQuery } from '@/lib/convex-cache';

beforeEach(() => {
  cacheCalls.length = 0;
  queryMock.mockReset();
  setAuthMock.mockReset();
  vi.stubEnv('NEXT_PUBLIC_CONVEX_URL', 'https://example.convex.cloud');
});

describe('fetchPublicQuery', () => {
  it('reads the query without any token', async () => {
    queryMock.mockResolvedValue({ items: [1, 2] });
    const out = await fetchPublicQuery(
      api.publications.listPublished,
      { sort: 'recent' },
      { revalidate: 600 },
    );
    expect(out).toEqual({ items: [1, 2] });
    expect(queryMock).toHaveBeenCalledWith(api.publications.listPublished, {
      sort: 'recent',
    });
    expect(setAuthMock).not.toHaveBeenCalled();
  });

  it('caches for the requested window and tags the entry', async () => {
    queryMock.mockResolvedValue([]);
    await fetchPublicQuery(
      api.experts.listExperts,
      {},
      { revalidate: 600, tags: ['experts'] },
    );
    const { options } = cacheCalls[0];
    expect(options.revalidate).toBe(600);
    expect(options.tags).toEqual(
      expect.arrayContaining(['convex-public', 'experts']),
    );
  });

  it('keys the entry on the function and on its arguments, not on key order', async () => {
    queryMock.mockResolvedValue([]);
    await fetchPublicQuery(
      api.publications.listPublished,
      { sort: 'recent', themes: ['a'] },
      { revalidate: 60 },
    );
    await fetchPublicQuery(
      api.publications.listPublished,
      { themes: ['a'], sort: 'recent' },
      { revalidate: 60 },
    );
    await fetchPublicQuery(
      api.publications.listPublished,
      { sort: 'recent', themes: ['b'] },
      { revalidate: 60 },
    );
    const [first, reordered, other] = cacheCalls.map((c) =>
      c.keyParts.join('|'),
    );
    expect(first).toContain('publications:listPublished');
    expect(reordered).toBe(first);
    expect(other).not.toBe(first);
  });

  it('lets a failure through: nothing is cached, the caller decides the fallback', async () => {
    queryMock.mockRejectedValue(new Error('backend down'));
    await expect(
      fetchPublicQuery(api.experts.listExperts, {}, { revalidate: 600 }),
    ).rejects.toThrow('backend down');
  });

  it('fails loudly when the deployment URL is missing', async () => {
    vi.stubEnv('NEXT_PUBLIC_CONVEX_URL', '');
    await expect(
      fetchPublicQuery(api.experts.listExperts, {}, { revalidate: 60 }),
    ).rejects.toThrow(/NEXT_PUBLIC_CONVEX_URL/);
  });

  it('keys the entry on the deployment URL', async () => {
    queryMock.mockResolvedValue([]);
    const before = cacheCalls.length;
    await fetchPublicQuery(
      api.publications.listPublished,
      {},
      { revalidate: 60 },
    );
    const key = cacheCalls[before].keyParts;
    expect(key).toContain('https://example.convex.cloud');
  });
});
