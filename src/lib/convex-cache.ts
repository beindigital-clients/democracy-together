import { unstable_cache } from 'next/cache';
import { ConvexHttpClient } from 'convex/browser';
import {
  getFunctionName,
  type FunctionArgs,
  type FunctionReference,
  type FunctionReturnType,
} from 'convex/server';
import { convexToJson, jsonToConvex } from 'convex/values';

// PUBLIC CONVEX READS FOR SERVER-RENDERED PAGES (cost incident, Dec 2026).
//
// WHY NOT `fetchQuery` from `convex/nextjs`: it sets `cache: 'no-store'` on its
// request (node_modules/convex/dist/esm/nextjs/index.js). During a render, an
// uncached fetch opts the whole route out of static generation, so a page that
// reads Convex that way can never be prerendered or refreshed by ISR, whatever
// `revalidate` it declares: every visit, bot hit included, runs a function.
//
// What this does instead: a plain `ConvexHttpClient` (no token, so PUBLIC data
// only: anything gated by the visitor's session must keep using `fetchQuery`
// with a token, in an `(app)` page) wrapped in `unstable_cache`. The backend is
// asked once per `revalidate` window per distinct (function, arguments), and
// the page stays prerenderable.
//
// A failure is not cached: `unstable_cache` stores nothing when the function
// throws, and the error reaches the caller, which decides (`fetchOrFallback`).
//
// Entries can be dropped on demand with `revalidateTag(CONVEX_PUBLIC_TAG)` or
// the per-function tag `convex:<module>:<name>`. No endpoint does it today:
// pages refresh on their `revalidate` timer, which needs no secret.
export const CONVEX_PUBLIC_TAG = 'convex-public';

// Stable JSON: object keys sorted, so `{a, b}` and `{b, a}` share an entry.
function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries
      .map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`)
      .join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

export async function fetchPublicQuery<
  Query extends FunctionReference<'query'>,
>(
  query: Query,
  args: FunctionArgs<Query>,
  options: { revalidate: number; tags?: string[] },
): Promise<FunctionReturnType<Query>> {
  const url = process.env.NEXT_PUBLIC_CONVEX_URL;
  if (!url)
    throw new Error('Missing environment variable NEXT_PUBLIC_CONVEX_URL');

  const name = getFunctionName(query);
  const cached = unstable_cache(
    async () => {
      const value = await new ConvexHttpClient(url).query(query, args);
      // The data cache stores JSON: Convex values (bigint, bytes) go through
      // their own JSON encoding so they survive the round trip.
      return convexToJson(value);
    },
    // The deployment URL is part of the key: a preview that points at another
    // Convex backend must never read entries written for production.
    ['convex-public-query', url, name, stableStringify(args)],
    {
      revalidate: options.revalidate,
      tags: [CONVEX_PUBLIC_TAG, `convex:${name}`, ...(options.tags ?? [])],
    },
  );
  return jsonToConvex(await cached());
}
