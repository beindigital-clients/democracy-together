// @vitest-environment edge-runtime
import { afterEach, describe, expect, it, vi } from 'vitest';
import { requireSiteUrl } from './lib/siteUrl';

// A missing SITE_URL used to fall back to `localhost` (17 places) or to the
// beta host (2 places): e-mails went out with links pointing nowhere, or at
// the wrong site. It now fails where the link is built.
describe('requireSiteUrl', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('returns the origin without trailing slashes', () => {
    vi.stubEnv('SITE_URL', 'https://example.org//');
    expect(requireSiteUrl()).toBe('https://example.org');
  });

  it.each(['', '   '])('throws when the variable is %j', (value) => {
    vi.stubEnv('SITE_URL', value);
    expect(() => requireSiteUrl()).toThrow(/SITE_URL is not set/);
  });
});
