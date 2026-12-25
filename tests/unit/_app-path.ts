import { existsSync } from 'node:fs';
import { join } from 'node:path';

// `src/app/[locale]` is split into two ROUTE GROUPS, `(site)` (public pages,
// static / ISR) and `(app)` (session pages), which add no URL segment. Tests
// that read page sources by URL path go through here so they do not care which
// group a route lives in.
export const LOCALE_ROOT = join(process.cwd(), 'src', 'app', '[locale]');
export const ROUTE_GROUPS = ['(site)', '(app)'] as const;

const ROOTS = [LOCALE_ROOT, ...ROUTE_GROUPS.map((g) => join(LOCALE_ROOT, g))];

/** Every existing folder for a route (`'tribune/[id]'`), across the groups. */
export function routeDirs(rel: string): string[] {
  const parts = rel ? rel.split('/') : [];
  return ROOTS.map((root) => join(root, ...parts)).filter((dir) =>
    existsSync(dir),
  );
}

/** Absolute path of a file under `[locale]`, wherever its group is. */
export function routeFile(...segments: string[]): string {
  const rel = segments.join('/').split('/').filter(Boolean);
  for (const root of ROOTS) {
    const candidate = join(root, ...rel);
    if (existsSync(candidate)) return candidate;
  }
  return join(LOCALE_ROOT, ...rel);
}
