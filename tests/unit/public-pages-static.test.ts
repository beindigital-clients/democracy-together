import { describe, it, expect } from 'vitest';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { PROTECTED_SEGMENTS } from '@/lib/protected-routes';

// PUBLIC PAGES MUST BE SERVED BY THE CDN (cost incident, Dec 2026).
//
// The whole site used to be dynamic (139 routes marked `ƒ`): the locale layout
// wrapped everything in `ConvexAuthNextjsServerProvider`, which reads the
// session cookie, and the header read it again. Every anonymous page view, bot
// hit included, ran a function and moved bytes from the origin ("Fast Origin
// Transfer", 342 GB in December).
//
// The tree is now split in two route groups under `src/app/[locale]/`:
//   (site) public pages, no session read on the server -> static / ISR;
//   (app)  private zones and pages whose content depends on the visitor
//          (members-only gating), which keep the cookie-reading provider.
//
// These tests are the guard rail: they fail the day someone reads the session,
// the cookies or the headers from a public page (directly, or through any
// module it imports), which would silently make the route dynamic again.

const ROOT = process.cwd();
const LOCALE_DIR = join(ROOT, 'src', 'app', '[locale]');
const SITE_DIR = join(LOCALE_DIR, '(site)');
const APP_DIR = join(LOCALE_DIR, '(app)');

// Anything that opts a route into per-request rendering.
const DYNAMIC_APIS: Array<[string, RegExp]> = [
  ['next/headers', /from\s+['"]next\/headers['"]/],
  ['isAuthenticatedNextjs', /\bisAuthenticatedNextjs\b/],
  ['convexAuthNextjsToken', /\bconvexAuthNextjsToken\b/],
  ['ConvexAuthNextjsServerProvider', /\bConvexAuthNextjsServerProvider\b/],
  ['cookies()', /\bcookies\s*\(\s*\)/],
  ['headers()', /\bheaders\s*\(\s*\)/],
  ["dynamic = 'force-dynamic'", /dynamic\s*=\s*['"]force-dynamic['"]/],
];

function walk(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

// Comments may name the APIs they forbid: only code counts.
const stripComments = (source: string) =>
  source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');

const isSource = (f: string) => /\.(ts|tsx)$/.test(f) && !/\.test\./.test(f);

function resolveImport(from: string, spec: string): string | null {
  let base: string;
  if (spec.startsWith('@/')) base = join(ROOT, 'src', spec.slice(2));
  else if (spec.startsWith('.')) base = resolve(dirname(from), spec);
  else return null; // package or `@convex/...` alias: not part of the page tree
  for (const candidate of [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    join(base, 'index.ts'),
    join(base, 'index.tsx'),
  ]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return null;
}

// Every source module reachable from `entries` through static imports.
function reachable(entries: string[]): Set<string> {
  const seen = new Set<string>();
  const queue = [...entries];
  while (queue.length > 0) {
    const file = queue.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    const source = readFileSync(file, 'utf8');
    for (const m of source.matchAll(
      /(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g,
    )) {
      const target = resolveImport(file, m[1]);
      if (target && isSource(target)) queue.push(target);
    }
  }
  return seen;
}

const siteSources = walk(SITE_DIR).filter(isSource);
const rootLayout = join(LOCALE_DIR, 'layout.tsx');

describe('route groups of src/app/[locale]', () => {
  it('has a (site) group for public pages and an (app) group for session pages', () => {
    expect(statSync(SITE_DIR).isDirectory()).toBe(true);
    expect(statSync(APP_DIR).isDirectory()).toBe(true);
    expect(existsSync(join(SITE_DIR, 'layout.tsx'))).toBe(true);
    expect(existsSync(join(APP_DIR, 'layout.tsx'))).toBe(true);
    expect(existsSync(join(SITE_DIR, 'page.tsx'))).toBe(true); // the home page
  });

  it('keeps every gated zone of the middleware in (app)', () => {
    for (const segment of PROTECTED_SEGMENTS) {
      expect(
        existsSync(join(APP_DIR, segment)),
        `${segment} must live in (app)`,
      ).toBe(true);
      expect(
        existsSync(join(SITE_DIR, segment)),
        `${segment} must not live in (site)`,
      ).toBe(false);
    }
  });

  it('keeps the sign-in pages and the members-only pages in (app)', () => {
    for (const path of [
      'connexion',
      'connexion-otp',
      'inscription',
      'mot-de-passe-oublie',
      'paiement',
      // Members-only gating: Convex decides what is served from the token.
      'membres',
      'bibliotheque',
      'thematiques/[slug]',
      'kohop/invitation',
    ]) {
      expect(existsSync(join(APP_DIR, path)), `${path} in (app)`).toBe(true);
      expect(existsSync(join(SITE_DIR, path)), `${path} not in (site)`).toBe(
        false,
      );
    }
  });
});

describe('public pages do not opt into per-request rendering', () => {
  it('has public pages to check', () => {
    expect(siteSources.length).toBeGreaterThan(40);
  });

  it('reads no session, cookie or header from the (site) tree or anything it imports', () => {
    const offenders: string[] = [];
    const layout = join(SITE_DIR, 'layout.tsx');
    for (const file of reachable([layout, ...siteSources])) {
      const source = stripComments(readFileSync(file, 'utf8'));
      for (const [label, pattern] of DYNAMIC_APIS) {
        if (pattern.test(source)) {
          offenders.push(`${file.replace(ROOT + '/', '')}: ${label}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it('the shared locale layout does not read the session either', () => {
    const offenders: string[] = [];
    for (const file of reachable([rootLayout])) {
      const source = stripComments(readFileSync(file, 'utf8'));
      for (const [label, pattern] of DYNAMIC_APIS) {
        if (pattern.test(source)) {
          offenders.push(`${file.replace(ROOT + '/', '')}: ${label}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it('(site) mounts the client-only auth provider, (app) the cookie-reading one', () => {
    const site = readFileSync(join(SITE_DIR, 'layout.tsx'), 'utf8');
    const app = readFileSync(join(APP_DIR, 'layout.tsx'), 'utf8');
    const clientOnly = readFileSync(
      join(ROOT, 'src/components/providers/client-only-auth-provider.tsx'),
      'utf8',
    );
    expect(site).toMatch(/ClientOnlyAuthProvider/);
    expect(site).not.toMatch(/ConvexAuthNextjsServerProvider/);
    // The client half of the provider ships through the pnpm patch, with no
    // `serverState`: it must not be handed one.
    expect(clientOnly).toMatch(/@convex-dev\/auth\/nextjs\/client/);
    expect(clientOnly).not.toMatch(/serverState=/);
    expect(app).toMatch(/ConvexAuthNextjsServerProvider/);
    // The (app) header carries the session read on the server (no layout
    // shift for signed-in members); the (site) header never does.
    expect(app).toMatch(/isAuthenticatedNextjs/);
  });
});

describe('every public page states how it is refreshed', () => {
  // A page is either regenerated on a timer (`export const revalidate = <s>`)
  // or it reads `searchParams` and is therefore rendered per request (its
  // Convex reads are cached instead, see `src/lib/convex-cache.ts`).
  const pages = siteSources.filter((f) => /\/page\.tsx$/.test(f));

  it('has pages', () => {
    expect(pages.length).toBeGreaterThan(30);
  });

  it('exports a numeric `revalidate` unless the page reads searchParams', () => {
    const missing: string[] = [];
    for (const file of pages) {
      const source = readFileSync(file, 'utf8');
      // A client page cannot export route segment config: it is prerendered
      // once and never reads the server session.
      if (/^\s*['"]use client['"]/.test(source)) continue;
      const readsSearchParams = /\bsearchParams\b/.test(source);
      const hasRevalidate =
        /export\s+const\s+revalidate\s*=\s*(\d+|false)\b/.test(source) ||
        /export\s+const\s+dynamic\s*=\s*['"]force-static['"]/.test(source);
      if (!readsSearchParams && !hasRevalidate) {
        missing.push(file.replace(ROOT + '/', ''));
      }
    }
    expect(missing).toEqual([]);
  });

  it('never revalidates faster than every 60 seconds', () => {
    for (const file of pages) {
      const m = readFileSync(file, 'utf8').match(
        /export\s+const\s+revalidate\s*=\s*(\d+)/,
      );
      if (m) expect(Number(m[1]), file).toBeGreaterThanOrEqual(60);
    }
  });
});

// A NESTED `not-found.tsx` GOES DYNAMIC UNLESS ITS SEGMENT PINS THE LOCALE.
//
// Measured on a production build: `/fr/le-reseau/<unknown slug>` answered 500
// (DYNAMIC_SERVER_USAGE). The segment's `not-found.tsx` calls
// `getTranslations('errors')` without a locale; next-intl then falls back to the
// request headers, which an ISR render may not read. `next build` cannot see it
// (no slug is prerendered), so the failure only shows at runtime. A layout in
// the same folder that calls `setRequestLocale(locale)` fixes it.
describe('segment not-found files in (site)', () => {
  const nested = walk(SITE_DIR).filter(
    (f) =>
      f.endsWith(`${join('/', 'not-found.tsx')}`) && dirname(f) !== SITE_DIR,
  );

  it('finds the nested not-found files', () => {
    expect(nested.length).toBeGreaterThan(0);
  });

  it('pins the locale in a sibling layout', () => {
    const unpinned = nested.filter((f) => {
      const layout = join(dirname(f), 'layout.tsx');
      return (
        !existsSync(layout) ||
        !/setRequestLocale\s*\(/.test(readFileSync(layout, 'utf8'))
      );
    });
    expect(unpinned.map((f) => f.replace(ROOT, ''))).toEqual([]);
  });
});
