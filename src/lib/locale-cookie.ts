import type { NextRequest, NextResponse } from 'next/server';

const LOCALE_COOKIE = 'NEXT_LOCALE';

/**
 * Drops the `NEXT_LOCALE` cookie next-intl sets on a visitor's first request.
 *
 * Why: a response that carries `Set-Cookie` is never cached by Vercel's CDN.
 * next-intl writes the cookie whenever the URL locale differs from what
 * `Accept-Language` suggests, which includes every crawler that sends no
 * `Accept-Language`: each first hit of a public page then ran a function
 * instead of being served from the cache (cost incident, Dec 2026).
 *
 * The cookie only matters once a visitor has chosen a language, and the
 * language switcher writes it itself. A visitor who already carries the cookie
 * keeps getting it updated by next-intl, as before.
 */
export function dropLocaleCookieForNewVisitors<T extends NextResponse>(
  request: NextRequest,
  response: T,
): T {
  if (request.cookies.has(LOCALE_COOKIE)) return response;
  const all = response.headers.getSetCookie();
  if (!all.some((c) => c.startsWith(`${LOCALE_COOKIE}=`))) return response;
  response.headers.delete('set-cookie');
  for (const c of all) {
    if (!c.startsWith(`${LOCALE_COOKIE}=`)) {
      response.headers.append('set-cookie', c);
    }
  }
  return response;
}
