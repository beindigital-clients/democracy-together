import { afterEach, describe, expect, it, vi } from 'vitest';
import robots from '@/app/robots';
import sitemap from '@/app/sitemap';
import { GET as llms } from '@/app/llms.txt/route';
import { isPreLaunch } from '@/lib/pre-launch';

// While DEMO_NOINDEX is set, the site is a demo. The X-Robots-Tag header
// (next.config.ts) is not enough on its own: robots.txt, the sitemap and
// /llms.txt all INVITE crawlers and AI assistants, so they must switch off
// together, from the same variable.

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('isPreLaunch', () => {
  it('is on for any non-empty value, off otherwise', () => {
    expect(isPreLaunch({ DEMO_NOINDEX: '1' })).toBe(true);
    expect(isPreLaunch({ DEMO_NOINDEX: 'true' })).toBe(true);
    expect(isPreLaunch({ DEMO_NOINDEX: '' })).toBe(false);
    expect(isPreLaunch({})).toBe(false);
  });
});

describe('with DEMO_NOINDEX set', () => {
  it('robots.txt disallows everything, AI crawlers included, and has no sitemap', () => {
    vi.stubEnv('DEMO_NOINDEX', '1');
    const r = robots();
    expect(r.sitemap).toBeUndefined();
    const rules = Array.isArray(r.rules) ? r.rules : [r.rules];
    expect(rules).toEqual([{ userAgent: '*', disallow: '/' }]);
  });

  it('the sitemap is empty', async () => {
    vi.stubEnv('DEMO_NOINDEX', '1');
    expect(await sitemap()).toEqual([]);
  });

  it('llms.txt is a "not public" stub with no link', async () => {
    vi.stubEnv('DEMO_NOINDEX', '1');
    const body = await (await llms()).text();
    expect(body).toMatch(/not public yet/i);
    expect(body).not.toMatch(/https?:\/\//);
  });
});

describe('without DEMO_NOINDEX', () => {
  it('robots.txt points to the sitemap and opens the public pages', () => {
    vi.stubEnv('DEMO_NOINDEX', '');
    const r = robots();
    expect(r.sitemap).toMatch(/\/sitemap\.xml$/);
    const rules = Array.isArray(r.rules) ? r.rules : [r.rules];
    expect(rules.some((x) => x.allow === '/')).toBe(true);
  });
});
