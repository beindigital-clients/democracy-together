import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderToString } from 'react-dom/server';
import { createElement } from 'react';

// Public pages are prerendered at build time. The client provider of
// `@convex-dev/auth` throws "Missing environment variable
// `NEXT_PUBLIC_CONVEX_URL`" when it has no storage namespace, and a Vercel
// preview deployment may have no Convex URL at all: every preview build
// failed on the first public page (cost-incident PR).
// The provider's cache-invalidation action imports `next/headers`, which does
// not exist outside a Next.js server.
vi.mock('next/headers', () => ({ cookies: vi.fn(), headers: vi.fn() }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('ClientOnlyAuthProvider without NEXT_PUBLIC_CONVEX_URL', () => {
  it('prerenders its children', async () => {
    vi.resetModules();
    delete process.env.NEXT_PUBLIC_CONVEX_URL;
    const { ClientOnlyAuthProvider } =
      await import('@/components/providers/client-only-auth-provider');
    const html = renderToString(
      createElement(
        ClientOnlyAuthProvider,
        null,
        createElement('p', null, 'public page'),
      ),
    );
    expect(html).toContain('public page');
  });
});
