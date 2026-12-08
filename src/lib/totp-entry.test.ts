import { describe, expect, it } from 'vitest';
import { sanitizeTotpEntry } from './totp-entry';

describe('sanitizeTotpEntry', () => {
  it('keeps a six-digit code typed from the app', () => {
    expect(sanitizeTotpEntry('123456')).toBe('123456');
    expect(sanitizeTotpEntry('123 456')).toBe('123 456');
  });

  it('drops letters, so the manual setup key cannot be typed in by mistake', () => {
    expect(sanitizeTotpEntry('7735NSSW6OHKUDSCC3HH3V4VB3JGK35')).toBe(
      '77356334335',
    );
  });

  it('keeps digits pasted with a dash', () => {
    expect(sanitizeTotpEntry('123-456')).toBe('123456');
  });
});
