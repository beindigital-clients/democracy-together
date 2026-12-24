import { describe, it, expect } from 'vitest';
import {
  KOHOP_IMAGE_BOUNDS,
  sniffImageType,
  validateImageMeta,
} from './kohopImages';

const bytes = (...b: number[]) => new Uint8Array(b);
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));

// THE TYPE COMES FROM THE FIRST BYTES — the browser's `Content-Type` and the
// file name are chosen by the sender. An SVG (which can carry a script) or a
// GIF is refused even when it is named `photo.jpg`.
describe('kohopImages — sniffImageType', () => {
  it('reconnaît un JPEG', () => {
    expect(sniffImageType(bytes(0xff, 0xd8, 0xff, 0xe0, 0, 0x10))).toBe(
      'image/jpeg',
    );
  });

  it('reconnaît un PNG', () => {
    expect(
      sniffImageType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0)),
    ).toBe('image/png');
  });

  it('reconnaît un WebP (RIFF....WEBP)', () => {
    expect(
      sniffImageType(
        bytes(...ascii('RIFF'), 1, 2, 3, 4, ...ascii('WEBP'), ...ascii('VP8 ')),
      ),
    ).toBe('image/webp');
  });

  it.each([
    ['un GIF', bytes(...ascii('GIF89a'), 0, 0)],
    ['un SVG', bytes(...ascii('<svg xmlns="http://www.w3.org/2000/svg">'))],
    ['du HTML', bytes(...ascii('<html><script>'))],
    ['un PDF', bytes(...ascii('%PDF-1.7'))],
    [
      'un RIFF qui n’est pas du WebP (WAV)',
      bytes(...ascii('RIFF'), 1, 2, 3, 4, ...ascii('WAVE')),
    ],
    ['un fichier vide', bytes()],
    ['un fichier trop court', bytes(0xff, 0xd8)],
  ])('refuse %s', (_label, head) => {
    expect(sniffImageType(head)).toBeNull();
  });
});

describe('kohopImages — validateImageMeta', () => {
  const ok = {
    alt: 'Une place de village au lever du jour',
    credit: 'Photo : A. Martin, 2026',
    rightsDeclared: true,
  };

  it('accepte des métadonnées complètes et les nettoie', () => {
    expect(
      validateImageMeta({ ...ok, alt: '  Une vue  ', credit: ' Moi ' }),
    ).toEqual({
      ok: true,
      alt: 'Une vue',
      credit: 'Moi',
    });
  });

  it.each([
    ['sans texte alternatif', { alt: '   ' }, 'INVALID_IMAGE_ALT'],
    [
      'avec un texte alternatif trop long',
      { alt: 'a'.repeat(KOHOP_IMAGE_BOUNDS.alt.max + 1) },
      'INVALID_IMAGE_ALT',
    ],
    ['sans crédit', { credit: '' }, 'INVALID_IMAGE_CREDIT'],
    [
      'avec un crédit trop long',
      { credit: 'c'.repeat(KOHOP_IMAGE_BOUNDS.credit.max + 1) },
      'INVALID_IMAGE_CREDIT',
    ],
    [
      'sans déclaration de droits',
      { rightsDeclared: false },
      'RIGHTS_REQUIRED',
    ],
  ])('refuse %s', (_label, patch, code) => {
    expect(validateImageMeta({ ...ok, ...patch })).toEqual({ ok: false, code });
  });

  it('un texte alternatif ne peut pas contenir de crochet ni de parenthèse qui casserait la syntaxe', () => {
    expect(validateImageMeta({ ...ok, alt: 'a ] b' })).toEqual({
      ok: false,
      code: 'INVALID_IMAGE_ALT',
    });
    expect(validateImageMeta({ ...ok, alt: 'a\nb' })).toEqual({
      ok: false,
      code: 'INVALID_IMAGE_ALT',
    });
  });

  it('fixe les limites décidées : 5 Mo, 6 images dans le texte', () => {
    expect(KOHOP_IMAGE_BOUNDS.maxBytes).toBe(5 * 1024 * 1024);
    expect(KOHOP_IMAGE_BOUNDS.maxInText).toBe(6);
  });
});
