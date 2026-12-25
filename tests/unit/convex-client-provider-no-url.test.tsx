import { describe, it, expect, vi, afterEach } from 'vitest';

// Public pages are prerendered at build time, which evaluates this client
// module on the build machine. A Vercel preview deployment may have no Convex
// URL at all; `new ConvexReactClient(undefined)` threw "Provided address was
// not an absolute URL" and failed every preview build (cost-incident PR).
afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('ConvexClientProvider without NEXT_PUBLIC_CONVEX_URL', () => {
  it('can be imported', async () => {
    vi.stubEnv('NEXT_PUBLIC_CONVEX_URL', '');
    vi.resetModules();
    delete process.env.NEXT_PUBLIC_CONVEX_URL;
    const mod = await import('@/components/providers/convex-client-provider');
    expect(typeof mod.ConvexClientProvider).toBe('function');
  });
});
