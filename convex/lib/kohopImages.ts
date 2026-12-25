// KOHOP — the rules for the photographs of a text, in one PURE module read by
// the server (to refuse) and by the browser (to tell the author before the
// upload). Nothing here touches the database or the storage.
//
// What was decided with the client:
//   - JPEG, PNG and WebP only, 5 MB at most. No SVG (it can carry a script),
//     no GIF.
//   - one cover, and six images in the text at most.
//   - every image has an alternative text and a credit line, in the language of
//     the text, and the author declares the rights (and the consent of the
//     people shown).

export const KOHOP_IMAGE_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;
export type KohopImageType = (typeof KOHOP_IMAGE_TYPES)[number];

export const KOHOP_IMAGE_BOUNDS = {
  maxBytes: 5 * 1024 * 1024,
  /** Images referenced from the body of one version. The cover is extra. */
  maxInText: 6,
  alt: { max: 250 },
  credit: { max: 200 },
  /** The browser shrinks the longest side to this before the upload. */
  maxSidePx: 2000,
} as const;

export const KOHOP_IMAGE_KINDS = ['cover', 'body'] as const;
export type KohopImageKind = (typeof KOHOP_IMAGE_KINDS)[number];

const starts = (bytes: Uint8Array, signature: readonly number[], at = 0) =>
  bytes.length >= at + signature.length &&
  signature.every((b, i) => bytes[at + i] === b);

const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));

/**
 * The real type of an image, from its first bytes. The sender's `Content-Type`
 * and file name are never trusted. `null` for anything else (SVG, GIF, HTML,
 * PDF, a RIFF file that is not WebP).
 */
export function sniffImageType(bytes: Uint8Array): KohopImageType | null {
  if (starts(bytes, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (starts(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    return 'image/png';
  if (starts(bytes, ascii('RIFF')) && starts(bytes, ascii('WEBP'), 8))
    return 'image/webp';
  return null;
}

export type ImageMetaProblem =
  'INVALID_IMAGE_ALT' | 'INVALID_IMAGE_CREDIT' | 'RIGHTS_REQUIRED';

export type ImageMetaResult =
  | { ok: true; alt: string; credit: string }
  | { ok: false; code: ImageMetaProblem };

// An alternative text goes between the brackets of `![alt](img:ID)`: a bracket
// or a line break in it would end the syntax early.
const ALT_FORBIDDEN = /[[\]\n\r]/;

export function validateImageMeta(input: {
  alt: string;
  credit: string;
  rightsDeclared: boolean;
}): ImageMetaResult {
  const alt = input.alt.trim();
  if (
    alt === '' ||
    alt.length > KOHOP_IMAGE_BOUNDS.alt.max ||
    ALT_FORBIDDEN.test(alt)
  ) {
    return { ok: false, code: 'INVALID_IMAGE_ALT' };
  }
  const credit = input.credit.trim();
  if (credit === '' || credit.length > KOHOP_IMAGE_BOUNDS.credit.max) {
    return { ok: false, code: 'INVALID_IMAGE_CREDIT' };
  }
  if (!input.rightsDeclared) return { ok: false, code: 'RIGHTS_REQUIRED' };
  return { ok: true, alt, credit };
}
