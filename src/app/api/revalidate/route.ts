import { createHash, timingSafeEqual } from 'node:crypto';
import { revalidatePath, revalidateTag } from 'next/cache';
import { CONVEX_PUBLIC_TAG } from '@/lib/convex-cache';

// ON-DEMAND CLEARING OF THE PUBLIC CACHES.
//
// Public pages are served from the CDN and refreshed on a timer (ISR windows
// of 2 to 60 minutes, plus the Convex data cache behind them). That is the
// intended cost model, but a flow that publishes content and looks for it on
// the public site at once, such as the browser journeys in CI, cannot wait for
// a window to elapse. This route says "now".
//
// SAFE BY DEFAULT: it answers 404 unless `REVALIDATE_SECRET` is set, and
// production does not set it, so there is no way to touch the cache from the
// outside. CI sets a throwaway value for the run (playwright.config.ts). If
// content editors ever need instant publication, setting the variable and
// calling this route from a trusted job is the way to get it.
//
// It only drops cached output; it reads and writes no data.
const digest = (value: string) => createHash('sha256').update(value).digest();

export async function POST(request: Request): Promise<Response> {
  const secret = process.env.REVALIDATE_SECRET;
  if (!secret) return new Response(null, { status: 404 });

  const given = request.headers.get('x-revalidate-secret') ?? '';
  // Hash both sides so the comparison has a fixed length.
  if (!timingSafeEqual(digest(given), digest(secret))) {
    return new Response(null, { status: 401 });
  }

  // `expire: 0`: the next request renders in the foreground instead of being
  // served stale while it refreshes.
  revalidateTag(CONVEX_PUBLIC_TAG, { expire: 0 });
  revalidatePath('/', 'layout');
  return Response.json({ revalidated: true });
}
