import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Colour tokens of `globals.css`, resolved per theme, and WCAG contrast
// computed from them. Shared by the contrast tests written after the
// 09/12 QA campaign (A11Y-001, INT-022, VIS-014): happy-dom computes no
// style, so the ratio is measured on the tokens a class names.

const css = readFileSync(join(process.cwd(), 'src/app/globals.css'), 'utf8');

export type Tokens = Record<string, string>;
export type Rgb = [number, number, number];

function block(selector: string): Tokens {
  const start = css.indexOf(`\n${selector} {`);
  if (start < 0) throw new Error(`globals.css: no block ${selector}`);
  const body = css.slice(start, css.indexOf('\n}', start));
  const tokens: Tokens = {};
  for (const m of body.matchAll(/^\s*--([\w-]+):\s*([^;]+);/gm))
    tokens[m[1]] = m[2].trim();
  return tokens;
}

// The jeunes dark block is a selector LIST; its first selector names it.
function darkJeunes(): Tokens {
  const start = css.indexOf("\n[data-theme='dark'][data-universe='jeunes'],");
  if (start < 0) throw new Error('globals.css: no dark jeunes block');
  const body = css.slice(start, css.indexOf('\n}', start));
  const tokens: Tokens = {};
  for (const m of body.matchAll(/^\s*--([\w-]+):\s*([^;]+);/gm))
    tokens[m[1]] = m[2].trim();
  return tokens;
}

const LIGHT = block(':root');
const DARK = { ...LIGHT, ...block("[data-theme='dark']") };

export const THEMES: Record<string, Tokens> = {
  light: LIGHT,
  dark: DARK,
  'jeunes light': { ...LIGHT, ...block("[data-universe='jeunes']") },
  'jeunes dark': {
    ...DARK,
    ...block("[data-universe='jeunes']"),
    ...darkJeunes(),
  },
};

/** An opaque token, `var()` followed. */
export function color(theme: Tokens, name: string): Rgb {
  const [rgb, alpha] = rgba(theme, name);
  if (alpha !== 1) throw new Error(`token --${name} is translucent`);
  return rgb;
}

/** A token as colour and alpha (`rgba()` tokens are translucent). */
export function rgba(theme: Tokens, name: string): [Rgb, number] {
  const value = theme[name.replace(/^color-/, '')];
  const ref = /^var\(--([\w-]+)\)$/.exec(value ?? '');
  if (ref) return rgba(theme, ref[1]);
  const hex = /^#([0-9a-f]{6})$/i.exec(value ?? '');
  if (hex) {
    const n = parseInt(hex[1], 16);
    return [[(n >> 16) & 255, (n >> 8) & 255, n & 255], 1];
  }
  const fn = /^rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)$/.exec(value ?? '');
  if (fn) return [[+fn[1], +fn[2], +fn[3]], +fn[4]];
  throw new Error(`token --${name}: ${value}`);
}

/** `top` at opacity `p` over `bottom`, as the browser composites it. */
export const over = (top: Rgb, p: number, bottom: Rgb): Rgb =>
  top.map((c, i) => c * p + bottom[i] * (1 - p)) as Rgb;

/** Token `name` painted over the opaque token `bottom`. */
export function layered(theme: Tokens, name: string, bottom: string): Rgb {
  const [rgb, alpha] = rgba(theme, name);
  return over(rgb, alpha, color(theme, bottom));
}

export function luminance([r, g, b]: Rgb): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function contrast(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** The text colour token a class list sets (`text-muted` gives `muted`). */
export function textToken(classes: string): string | null {
  for (const c of classes.split(/\s+/)) {
    const m = /^text-([a-z][\w-]*)$/.exec(c);
    if (
      m &&
      !/^(xs|sm|base|lg|xl|\d|\[|left|right|center|start|end)/.test(m[1])
    )
      return m[1];
  }
  return null;
}
