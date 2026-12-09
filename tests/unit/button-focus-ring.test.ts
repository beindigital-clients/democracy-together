import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buttonVariants } from '@/components/ui/button';

// FOCUS RING OF FILLED BUTTONS (QA VIS-005, WCAG 2.4.7 / 1.4.11).
//
// Measured on /fr in the light theme: the focus outline of "Rejoindre le
// réseau" was white (rgb 255 255 255) on the cream page, ~1.1:1. The button
// carries `transition-colors`, which animates `outline-color`: with the
// colour set ONLY under `:focus-visible`, the outline starts from the
// unfocused value — `currentColor`, the white label — and that is what a
// keyboard user (and the measuring tool) sees on Tab.
//
// happy-dom does not compute styles, so the test checks the contract that
// prevents it: every FILLED variant sets its outline colour statically (no
// `focus-visible:` prefix, so there is nothing to transition from), and that
// colour reaches 3:1 against the page and card backgrounds in both themes,
// computed from `globals.css`.

const css = readFileSync(join(process.cwd(), 'src/app/globals.css'), 'utf8');

type Tokens = Record<string, string>;

function block(selector: string): Tokens {
  const start = css.indexOf(`\n${selector} {`);
  if (start < 0) throw new Error(`globals.css: no block ${selector}`);
  const body = css.slice(start, css.indexOf('\n}', start));
  const tokens: Tokens = {};
  for (const m of body.matchAll(/^\s*--([\w-]+):\s*([^;]+);/gm))
    tokens[m[1]] = m[2].trim();
  return tokens;
}

const LIGHT = block(':root');
const DARK = { ...LIGHT, ...block("[data-theme='dark']") };
const THEMES: Record<string, Tokens> = {
  light: LIGHT,
  dark: DARK,
  'jeunes light': { ...LIGHT, ...block("[data-universe='jeunes']") },
  'jeunes dark': {
    ...DARK,
    ...block("[data-universe='jeunes']"),
    ...block("[data-theme='dark'] [data-universe='jeunes']"),
  },
};

type Rgb = [number, number, number];

function color(theme: Tokens, name: string): Rgb {
  const value = theme[name];
  const ref = /^var\(--([\w-]+)\)$/.exec(value ?? '');
  if (ref) return color(theme, ref[1]);
  const hex = /^#([0-9a-f]{6})$/i.exec(value ?? '');
  if (!hex) throw new Error(`token --${name}: ${value}`);
  const n = parseInt(hex[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function luminance([r, g, b]: Rgb): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

// The outline colour a class list sets WITHOUT a state prefix.
function staticOutlineToken(classes: string): string | null {
  for (const c of classes.split(/\s+/)) {
    const m = /^outline-([a-z][\w-]*)$/.exec(c);
    if (m && !/^(none|hidden|solid|dashed|dotted|double|offset)/.test(m[1]))
      return m[1];
  }
  return null;
}

const FILLED = ['default', 'destructive'] as const;

describe('anneau de focus des boutons pleins (VIS-005)', () => {
  for (const variant of FILLED) {
    it(`« ${variant} » : couleur du contour posée hors focus, ≥ 3:1 en clair et en sombre`, () => {
      const classes = buttonVariants({ variant });
      const token = staticOutlineToken(classes);
      expect(token, classes).not.toBeNull();
      for (const [name, theme] of Object.entries(THEMES)) {
        for (const bg of ['paper', 'surface']) {
          const ratio = contrast(color(theme, token!), color(theme, bg));
          expect(
            ratio,
            `${variant} / ${name} / --${bg}`,
          ).toBeGreaterThanOrEqual(3);
        }
      }
    });
  }

  it('globals.css : la couleur du contour au repos est celle du focus', () => {
    // Every filled link that is not a <Button> (bg-accent + transition-colors)
    // relies on this rule rather than on a class of its own.
    const focus = /:focus-visible \{\s*outline: 2px solid ([^;]+);/.exec(css);
    expect(focus).not.toBeNull();
    const resting =
      /\*,\s*::before,\s*::after \{\s*outline-color: ([^;]+);/.exec(css);
    expect(resting?.[1]).toBe(focus![1]);
  });

  it('le contour reste de 2 px, décalé de 2 px, au focus clavier', () => {
    const classes = buttonVariants({});
    expect(classes).toContain('focus-visible:outline-2');
    expect(classes).toContain('focus-visible:outline-offset-2');
  });
});
