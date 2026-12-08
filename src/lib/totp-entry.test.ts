import { describe, expect, it } from 'vitest';
import { sanitizeTotpEntry } from './totp-entry';

describe('sanitizeTotpEntry', () => {
  it('garde un code à six chiffres tapé depuis l’application', () => {
    expect(sanitizeTotpEntry('123456')).toBe('123456');
    expect(sanitizeTotpEntry('123 456')).toBe('123 456');
  });

  it('retire les lettres : la clé de configuration ne peut pas être saisie par erreur', () => {
    expect(sanitizeTotpEntry('7735NSSW6OHKUDSCC3HH3V4VB3JGK35')).toBe(
      '77356334335',
    );
  });

  it('garde les chiffres collés avec un tiret', () => {
    expect(sanitizeTotpEntry('123-456')).toBe('123456');
  });
});
