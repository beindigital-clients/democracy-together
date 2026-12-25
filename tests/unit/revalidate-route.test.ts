import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// On-demand clearing of the public caches (ISR pages and the Convex data
// cache). Public pages are refreshed on a timer (see
// tests/unit/public-pages-static.test.ts), so a flow that publishes content
// and immediately looks for it on the public site, such as the browser
// journeys in CI, needs a way to say "now". The route does nothing unless
// REVALIDATE_SECRET is set, so production, which does not set it, exposes no
// way to touch the cache.
const { revalidateTag, revalidatePath } = vi.hoisted(() => ({
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
}));
vi.mock('next/cache', () => ({ revalidateTag, revalidatePath }));

import * as route from '@/app/api/revalidate/route';

const { POST } = route;

const call = (secret?: string) =>
  POST(
    new Request('http://localhost/api/revalidate', {
      method: 'POST',
      headers: secret === undefined ? {} : { 'x-revalidate-secret': secret },
    }),
  );

beforeEach(() => {
  revalidateTag.mockClear();
  revalidatePath.mockClear();
});
afterEach(() => vi.unstubAllEnvs());

describe('POST /api/revalidate', () => {
  it('answers 404 and touches nothing when REVALIDATE_SECRET is not set', async () => {
    vi.stubEnv('REVALIDATE_SECRET', '');
    const res = await call('anything');
    expect(res.status).toBe(404);
    expect(revalidateTag).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('answers 401 without the secret or with a wrong one', async () => {
    vi.stubEnv('REVALIDATE_SECRET', 's3cret-value');
    expect((await call()).status).toBe(401);
    expect((await call('wrong')).status).toBe(401);
    expect((await call('s3cret-valu')).status).toBe(401);
    expect(revalidateTag).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('expires the Convex data tag and every page with the right secret', async () => {
    vi.stubEnv('REVALIDATE_SECRET', 's3cret-value');
    const res = await call('s3cret-value');
    expect(res.status).toBe(200);
    expect(revalidateTag).toHaveBeenCalledWith('convex-public', { expire: 0 });
    expect(revalidatePath).toHaveBeenCalledWith('/', 'layout');
  });

  it('is not reachable with GET', async () => {
    expect(Object.keys(route)).toEqual(['POST']);
  });
});
