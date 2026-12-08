import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  SESSION_KEY,
  clearStoredSession,
  msUntilExpiry,
  parseSession,
  readStoredSession,
  serializeSession,
  writeStoredSession,
} from './session-storage';

const TOKEN = 'ab'.repeat(32);
const NOW = 1_800_000_000_000;

function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('parseSession', () => {
  it('accepts a well-formed, unexpired session', () => {
    const raw = JSON.stringify({ token: TOKEN, expiresAt: NOW + 1000 });
    expect(parseSession(raw, NOW)).toEqual({
      token: TOKEN,
      expiresAt: NOW + 1000,
    });
  });

  it('refuses a missing, empty or non-JSON value', () => {
    expect(parseSession(null, NOW)).toBeNull();
    expect(parseSession(undefined, NOW)).toBeNull();
    expect(parseSession('', NOW)).toBeNull();
    expect(parseSession('{oops', NOW)).toBeNull();
    expect(parseSession('42', NOW)).toBeNull();
    expect(parseSession('null', NOW)).toBeNull();
  });

  it('refuses a token that does not look like a server token', () => {
    const bad = (token: unknown) =>
      parseSession(JSON.stringify({ token, expiresAt: NOW + 1000 }), NOW);
    expect(bad('short')).toBeNull();
    expect(bad('Z'.repeat(64))).toBeNull();
    expect(bad(12)).toBeNull();
    expect(bad(undefined)).toBeNull();
  });

  it('refuses an end time that is missing, invalid or already past', () => {
    const at = (expiresAt: unknown) =>
      parseSession(JSON.stringify({ token: TOKEN, expiresAt }), NOW);
    expect(at(NOW)).toBeNull();
    expect(at(NOW - 1)).toBeNull();
    expect(at('tomorrow')).toBeNull();
    expect(at(undefined)).toBeNull();
    expect(at(null)).toBeNull();
  });
});

describe('serializeSession', () => {
  it('round-trips through parseSession', () => {
    const session = { token: TOKEN, expiresAt: NOW + 5 };
    expect(parseSession(serializeSession(session), NOW)).toEqual(session);
  });

  it('writes only the two known fields', () => {
    const extra = { token: TOKEN, expiresAt: NOW + 5, role: 'manager' };
    expect(Object.keys(JSON.parse(serializeSession(extra)))).toEqual([
      'token',
      'expiresAt',
    ]);
  });
});

describe('stored session', () => {
  it('reads what was written, under the agreed key', () => {
    const storage = fakeStorage();
    vi.stubGlobal('localStorage', storage);
    writeStoredSession({ token: TOKEN, expiresAt: NOW + 1000 });
    expect(storage.data.has('dt-cloud-session')).toBe(true);
    expect(SESSION_KEY).toBe('dt-cloud-session');
    expect(readStoredSession(NOW)).toEqual({
      token: TOKEN,
      expiresAt: NOW + 1000,
    });
  });

  it('removes a stale entry when it reads one', () => {
    const storage = fakeStorage({
      [SESSION_KEY]: JSON.stringify({ token: TOKEN, expiresAt: NOW - 1 }),
    });
    vi.stubGlobal('localStorage', storage);
    expect(readStoredSession(NOW)).toBeNull();
    expect(storage.data.size).toBe(0);
  });

  it('clears the entry', () => {
    const storage = fakeStorage({ [SESSION_KEY]: 'x' });
    vi.stubGlobal('localStorage', storage);
    clearStoredSession();
    expect(storage.data.size).toBe(0);
  });

  it('survives storage that throws on every access', () => {
    const boom = () => {
      throw new Error('SecurityError');
    };
    vi.stubGlobal('localStorage', {
      getItem: boom,
      setItem: boom,
      removeItem: boom,
    });
    expect(readStoredSession(NOW)).toBeNull();
    expect(() =>
      writeStoredSession({ token: TOKEN, expiresAt: NOW + 1 }),
    ).not.toThrow();
    expect(() => clearStoredSession()).not.toThrow();
  });

  it('survives a missing storage object', () => {
    vi.stubGlobal('localStorage', undefined);
    expect(readStoredSession(NOW)).toBeNull();
    expect(() => clearStoredSession()).not.toThrow();
  });
});

describe('msUntilExpiry', () => {
  it('is the remaining time, never negative', () => {
    expect(msUntilExpiry(NOW + 5000, NOW)).toBe(5000);
    expect(msUntilExpiry(NOW - 5000, NOW)).toBe(0);
  });

  it('is clamped to what setTimeout accepts', () => {
    expect(msUntilExpiry(NOW + 10 ** 12, NOW)).toBe(2 ** 31 - 1);
  });
});
