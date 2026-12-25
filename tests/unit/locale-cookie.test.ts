import { describe, it, expect } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';
import { dropLocaleCookieForNewVisitors } from '@/lib/locale-cookie';

// A `Set-Cookie` on a response makes Vercel's CDN skip its cache (`BYPASS`).
// next-intl sets NEXT_LOCALE on a visitor's first request whenever the URL
// locale differs from the Accept-Language one, which includes every crawler
// that sends no Accept-Language. That turned each first hit of a public page
// into an uncached function run (cost incident, Dec 2026). The cookie is only
// useful to a visitor who chose a language, so it is dropped for visitors who
// do not carry one yet; the language switcher writes it itself.

const req = (cookie?: string) =>
  new NextRequest('https://site.example/fr', {
    headers: cookie ? { cookie } : {},
  });

function withCookies(...cookies: string[]) {
  const res = NextResponse.next();
  for (const c of cookies) res.headers.append('set-cookie', c);
  return res;
}

describe('dropLocaleCookieForNewVisitors', () => {
  it('removes NEXT_LOCALE from the response when the request had none', () => {
    const res = dropLocaleCookieForNewVisitors(
      req(),
      withCookies('NEXT_LOCALE=fr; Path=/; SameSite=lax'),
    );
    expect(res.headers.getSetCookie()).toEqual([]);
    expect(res.headers.has('set-cookie')).toBe(false);
  });

  it('keeps other cookies, such as the auth ones', () => {
    const res = dropLocaleCookieForNewVisitors(
      req(),
      withCookies('NEXT_LOCALE=fr; Path=/', '__convexAuthJWT=abc; HttpOnly'),
    );
    expect(res.headers.getSetCookie()).toEqual([
      '__convexAuthJWT=abc; HttpOnly',
    ]);
  });

  it('keeps the cookie in sync for a visitor who already has one', () => {
    const res = dropLocaleCookieForNewVisitors(
      req('NEXT_LOCALE=en'),
      withCookies('NEXT_LOCALE=fr; Path=/'),
    );
    expect(res.headers.getSetCookie()).toEqual(['NEXT_LOCALE=fr; Path=/']);
  });

  it('leaves a response without cookies untouched', () => {
    const res = NextResponse.next();
    expect(dropLocaleCookieForNewVisitors(req(), res)).toBe(res);
  });
});
