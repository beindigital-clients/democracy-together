import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

// PERF-006 — framer-motion's full `motion` component (about 122 KB raw)
// was in the JavaScript of EVERY public page. The site only plays
// entrance fades, a scroll parallax and bar fills: `m` components under
// `LazyMotion` with the `domAnimation` feature set cover them, and the
// features load in their own chunk after the page is interactive.
//
// The bundle size itself is measured by `pnpm build`; this file holds the
// source contract that keeps it small — a single `motion` import would bring
// the whole feature set back into the first load.

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory()
      ? files(p)
      : /\.tsx?$/.test(name) && !/\.test\./.test(name)
        ? [p]
        : [];
  });
}

const sources = files('src').map((f) => ({
  f,
  src: readFileSync(f, 'utf8'),
}));

function framerImports(src: string): string[] {
  return [
    ...src.matchAll(
      /import\s*\{([^}]*)\}\s*from\s*'(?:framer-motion|motion\/react)'/g,
    ),
  ].flatMap((m) =>
    m[1]
      .split(',')
      .map((s) => s.trim().replace(/^type\s+/, ''))
      .filter(Boolean),
  );
}

describe('framer-motion chargé à la demande (PERF-006)', () => {
  it('aucun fichier n’importe le composant `motion` complet', () => {
    const offenders = sources
      .filter(({ src }) => framerImports(src).includes('motion'))
      .map(({ f }) => f);
    expect(offenders).toEqual([]);
  });

  it('aucun fichier n’importe les jeux de fonctionnalités en statique, hors du module chargé à la demande', () => {
    const offenders = sources
      .filter(({ f }) => !f.endsWith(join('motion', 'motion-features.ts')))
      .filter(({ src }) =>
        framerImports(src).some((n) => n === 'domAnimation' || n === 'domMax'),
      )
      .map(({ f }) => f);
    expect(offenders).toEqual([]);
  });

  it('le fournisseur enveloppe le site dans LazyMotion strict, fonctionnalités importées à la demande', () => {
    const provider = readFileSync(
      'src/components/motion/motion-provider.tsx',
      'utf8',
    );
    expect(provider).toMatch(/<LazyMotion[^>]*\bstrict\b/);
    expect(provider).toMatch(/import\(\s*'\.\/motion-features'\s*\)/);
  });
});
