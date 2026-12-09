import { describe, it, expect } from 'vitest';
import { PDF_TAIL_BYTES, isCompletePdf } from './fileCheck';

// QA FON-008 — a file holding only a `%PDF-1.4` header passed the deposit and
// the AI analysis then failed on it ("The PDF specified was not valid"). A
// PDF readers can open starts with `%PDF-` AND ends with the `%%EOF` marker
// in its last 1,024 bytes: both are checked, without parsing the file.

const enc = (s: string) => new TextEncoder().encode(s);
const head = (b: Uint8Array) => b.subarray(0, 8);
const tail = (b: Uint8Array) =>
  b.subarray(Math.max(0, b.length - PDF_TAIL_BYTES));
const check = (s: string | Uint8Array) => {
  const b = typeof s === 'string' ? enc(s) : s;
  return isCompletePdf(head(b), tail(b));
};

describe('fileCheck — PDF complet', () => {
  it('accepte un PDF qui commence par %PDF- et finit par %%EOF', () => {
    expect(check('%PDF-1.7\n1 0 obj\n<<>>\nendobj\ntrailer\n%%EOF')).toBe(true);
    // Readers tolerate a line ending (or a few bytes) after the marker.
    expect(check('%PDF-1.4\n…\n%%EOF\r\n')).toBe(true);
  });

  it('refuse un fichier réduit à l’en-tête', () => {
    expect(check('%PDF-1.4')).toBe(false);
    expect(check('%PDF-1.4 contenu tronqué sans fin')).toBe(false);
  });

  it('refuse un fichier sans en-tête PDF, même terminé par %%EOF', () => {
    expect(check('MZ\x90\x00 exécutable %%EOF')).toBe(false);
    expect(check('')).toBe(false);
  });

  it('cherche %%EOF seulement dans la fin du fichier', () => {
    const body = new Uint8Array(PDF_TAIL_BYTES + 100).fill(0x20);
    const early = new Uint8Array([...enc('%PDF-1.7 %%EOF'), ...body]);
    expect(check(early)).toBe(false);
    const late = new Uint8Array([...enc('%PDF-1.7'), ...body, ...enc('%%EOF')]);
    expect(check(late)).toBe(true);
  });
});
