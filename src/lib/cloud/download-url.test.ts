import { describe, expect, it } from 'vitest';
import { isSafeDownloadUrl } from './download-url';

const PAGE = 'https://democracy-together.org/fr/cloud';

describe('isSafeDownloadUrl', () => {
  it('accepts an https address', () => {
    expect(
      isSafeDownloadUrl('https://x.convex.cloud/api/storage/abc', PAGE),
    ).toBe(true);
  });

  it('accepts a relative address, which stays on the page origin', () => {
    expect(isSafeDownloadUrl('/files/abc', PAGE)).toBe(true);
  });

  it('refuses plain http on a public host', () => {
    expect(
      isSafeDownloadUrl('http://x.convex.cloud/api/storage/abc', PAGE),
    ).toBe(false);
  });

  it('accepts plain http on a local development host', () => {
    expect(
      isSafeDownloadUrl('http://127.0.0.1:3210/api/storage/abc', PAGE),
    ).toBe(true);
    expect(isSafeDownloadUrl('http://localhost:3210/x', PAGE)).toBe(true);
  });

  it('refuses script, data and other schemes', () => {
    expect(isSafeDownloadUrl('javascript:alert(1)', PAGE)).toBe(false);
    expect(isSafeDownloadUrl('data:text/html;base64,AAAA', PAGE)).toBe(false);
    expect(isSafeDownloadUrl('blob:https://x/abc', PAGE)).toBe(false);
    expect(isSafeDownloadUrl('ftp://x/abc', PAGE)).toBe(false);
  });

  it('refuses an address that cannot be parsed', () => {
    expect(isSafeDownloadUrl('http://', PAGE)).toBe(false);
    expect(isSafeDownloadUrl('x', 'not a base')).toBe(false);
  });
});
