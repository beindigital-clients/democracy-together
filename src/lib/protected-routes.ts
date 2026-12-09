import { routing } from '@/i18n/routing';

// Server-side gating of private areas (audit § 5.1).
//
// The finding: /admin/*, /espace-membre, /espaces and /notifications returned
// a 200 HTML page with "Chargement…", then redirected in JavaScript after
// 1.2 seconds. The DATA stayed protected — Convex's server-side RBAC holds —
// but at the HTTP level there was neither a 401 nor a 403, a blank page
// without JavaScript, and a visible flash on every visit.
//
// The gating decision lives here, as PURE functions: it runs in the
// middleware (hence on the edge runtime, with no access to the DOM or the
// database) and this is the only way to test it without starting Next.

// First segment of the routes reserved for a signed-in account. The ROLE
// check (admin, moderator…) stays on the Convex side: the middleware knows
// nothing about roles, it only decides "signed in or not".
//
// `cloud` is DELIBERATELY absent. The cloud space is for guests: people whose
// address is on the guest list and who have no site account. A signed-out
// visitor must reach the page, which does its own sign-in (a code sent by
// e-mail). Listing it here would send every guest to /connexion, a door they
// cannot open. Its private nature is kept by the page's own gate, the Convex
// session checks, and `Disallow` in robots.txt.
export const PROTECTED_SEGMENTS = [
  'admin',
  'espace-membre',
  'espaces',
  'notifications',
] as const;

const LOCALES: readonly string[] = routing.locales;

// Splits a path into an optional locale + the rest. The middleware runs
// BEFORE next-intl's locale redirect: a request may arrive with or without
// a prefix, and both must be guarded.
function splitLocale(pathname: string): {
  locale: string | null;
  rest: string;
} {
  const segments = pathname.split('/').filter(Boolean);
  if (segments.length > 0 && LOCALES.includes(segments[0])) {
    return { locale: segments[0], rest: segments.slice(1).join('/') };
  }
  return { locale: null, rest: segments.join('/') };
}

export function isProtectedPath(pathname: string): boolean {
  const { rest } = splitLocale(pathname);
  if (!rest) return false;
  const first = rest.split('/')[0];
  // Compare on the whole SEGMENT, never on a string prefix:
  // otherwise /administration or /espaces-verts would be locked by mistake.
  return (PROTECTED_SEGMENTS as readonly string[]).includes(first);
}

// Query parameter that carries the page to open after sign-in. The same
// name the two-factor page already reads (`/connexion/deux-facteurs?suite=`).
export const NEXT_PARAM = 'suite';

// Pages that sign the user in: never a return target, or the visitor would
// loop back to the form they just filled in.
const SIGN_IN_SEGMENTS = ['connexion', 'connexion-otp', 'mot-de-passe-oublie'];

const MAX_NEXT_LENGTH = 2048;
const PROBE_ORIGIN = 'http://next.invalid';

// The return path, made SAFE (QA FON-007). The value comes from the URL, so
// anyone can write it: without this check, `?suite=//evil.example` would
// turn the sign-in page into an open redirect. Only a same-origin relative
// path is kept: it must start with ONE slash, carry no backslash (browsers
// read `/\host` as `//host`) and no control character (the URL parser drops
// tabs and line breaks, so `/\t/host` becomes `//host`), and still be a path
// on this origin once normalized (`/.//host` normalizes to `//host`).
//
// The locale prefix is removed: the localized router (`@/i18n/navigation`)
// adds the current locale back. Returns null when the value is unusable; the
// caller then falls back to its default page.
export function safeNextPath(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string' || raw.length > MAX_NEXT_LENGTH) return null;
  if (!raw.startsWith('/') || raw.startsWith('//')) return null;
  // eslint-disable-next-line no-control-regex
  if (/[\\\u0000-\u001f\u007f]/.test(raw)) return null;

  let url: URL;
  try {
    url = new URL(raw, PROBE_ORIGIN);
  } catch {
    return null;
  }
  if (url.origin !== PROBE_ORIGIN) return null;

  // An empty segment anywhere (`/.//host` normalized, `/fr//host`) is
  // refused: no page of the site has one, and it is how a path turns into a
  // host.
  if (url.pathname.includes('//')) return null;
  const { rest } = splitLocale(url.pathname);
  if (SIGN_IN_SEGMENTS.includes(rest.split('/')[0])) return null;
  return `/${rest}${url.search}${url.hash}`;
}

// Redirect target for a signed-out visitor. We keep the locale of the
// requested page: sending an English speaker to /fr/connexion would be an
// unrequested language switch. The requested page itself rides along in
// `suite` (QA FON-007), so that signing in leads back to it instead of the
// member area's home.
export function signInPathFor(pathname: string, search = ''): string {
  const { locale } = splitLocale(pathname);
  const base = `/${locale ?? routing.defaultLocale}/connexion`;
  const next = safeNextPath(`${pathname}${search}`);
  return next ? `${base}?${NEXT_PARAM}=${encodeURIComponent(next)}` : base;
}
