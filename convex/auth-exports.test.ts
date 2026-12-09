import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Anti-regression guard (issue #66).
//
// `convex/auth.ts` did not export `isAuthenticated`, mandatory since
// convex-auth 0.0.76. Consequence: `convexAuthNextjsMiddleware` (src/proxy.ts)
// called a function missing from the deployment on every request to a
// protected route, and EVERY authenticated page responded 500 — member area and
// back office included.
//
// This defect is invisible when signed out: that is why it got through the audit, the
// review and 300 unit tests. It took a session existing for it to
// show up, which the E2E suite had never reached.
//
// The file touches `process.env` on load and stays excluded from the glob of all
// test files: we therefore read its SOURCE, as dev-oracles.test.ts
// does for the DEV oracles.
const here = fileURLToPath(new URL('.', import.meta.url));
const source = readFileSync(`${here}auth.ts`, 'utf8');

// Every name the file exports: the destructuring of the `convexAuth()` result,
// and the `signIn` action re-registered next to it (QA SEC-001, see auth.ts).
function exportedNames(): string[] {
  const destructured =
    /export const \{([^}]*)\} = library;/.exec(source)?.[1] ?? '';
  const single = [...source.matchAll(/export const (\w+) = /g)].map(
    (m) => m[1],
  );
  return [...destructured.split(',').map((s) => s.trim()), ...single].filter(
    Boolean,
  );
}

describe('convex/auth.ts — exports exigés par Convex Auth', () => {
  it.each(['auth', 'signIn', 'signOut', 'store', 'isAuthenticated'])(
    '%s figure dans les exports de convex/auth.ts',
    (name) => {
      expect(exportedNames()).toContain(name);
    },
  );

  it("n'exporte pas l'action signIn de la bibliothèque sous un autre nom", () => {
    // A second public sign-in action, unwrapped, would answer NO_SELF_SIGNUP
    // again for an unknown address.
    expect(source).not.toMatch(/export const \{[^}]*\bsignIn\b[^}]*\}/);
    expect(source).not.toMatch(/export\s+\{[^}]*library/);
    expect(exportedNames().filter((n) => /signIn/i.test(n))).toEqual([
      'signIn',
    ]);
  });
});
