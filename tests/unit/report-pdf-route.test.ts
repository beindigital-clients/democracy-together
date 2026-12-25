import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// The annual-report PDF is relayed under a clean URL and file name (F-41). It is
// also the heaviest response of the site: a bot that fetches it repeatedly moves
// the file from Convex storage through a function every time ("Fast Origin
// Transfer", cost incident of Dec 2026). The CDN must hold it for long and
// refresh it in the background, and a conditional request must stay cheap.

const fetchQuery = vi.fn();
vi.mock('convex/nextjs', () => ({
  fetchQuery: (...args: unknown[]) => fetchQuery(...args),
}));

import { GET } from '@/app/[locale]/(site)/rapports/[year]/rapport.pdf/route';

const PDF = {
  url: 'https://storage.example/report.pdf',
  contentHash: 'abc123',
  size: 4,
};
const params = (locale: string, year: string) => ({
  params: Promise.resolve({ locale, year }),
});
const request = (headers: Record<string, string> = {}) =>
  new Request('https://site.example/fr/rapports/2026/rapport.pdf', { headers });

beforeEach(() => {
  fetchQuery.mockReset();
  fetchQuery.mockResolvedValue(PDF);
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('%PDF', { status: 200 })),
  );
});
afterEach(() => vi.unstubAllGlobals());

describe('rapport.pdf — cache', () => {
  it('lets the CDN keep the file for a day and refresh it in the background', async () => {
    const res = await GET(request(), params('fr', '2026'));
    const cc = res.headers.get('cache-control') ?? '';
    expect(res.status).toBe(200);
    expect(cc).toMatch(/\bpublic\b/);
    expect(cc).toMatch(/s-maxage=86400\b/);
    expect(cc).toMatch(/stale-while-revalidate=\d+/);
  });

  it('keeps the clean file name and the content-hash ETag', async () => {
    const res = await GET(request(), params('fr', '2026'));
    expect(res.headers.get('content-disposition')).toMatch(
      /^attachment; filename="[^"]+\.pdf"$/,
    );
    expect(res.headers.get('etag')).toBe('"abc123"');
    expect(res.headers.get('content-type')).toBe('application/pdf');
  });

  it('answers a matching conditional request with an empty 304', async () => {
    const res = await GET(
      request({ 'if-none-match': '"abc123"' }),
      params('fr', '2026'),
    );
    expect(res.status).toBe(304);
    expect(await res.text()).toBe('');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('never caches an error at the CDN', async () => {
    fetchQuery.mockResolvedValue(null);
    const res = await GET(request(), params('fr', '2026'));
    expect(res.status).toBe(404);
    expect(res.headers.get('cache-control') ?? '').not.toMatch(/s-maxage/);
  });
});
