import { describe, it, expect, vi } from 'vitest';
import { createTranslator, type AbstractIntlMessages } from 'next-intl';
import type { Metadata } from 'next';
import { routing } from '@/i18n/routing';
import { SITE_NAME } from '@/lib/seo';

// SEO-005 — the five home pages and the 404 page all served the bare title
// "Democracy Together": six identical titles, none saying what the site is.

vi.mock('next-intl/server', () => ({
  getTranslations: async ({
    locale,
    namespace,
  }: {
    locale: string;
    namespace: string;
  }) => {
    const messages = (await import(`@/messages/${locale}.json`))
      .default as AbstractIntlMessages;
    return createTranslator({ locale, messages, namespace });
  },
  setRequestLocale: () => undefined,
}));

vi.mock('@/i18n/navigation', () => ({
  Link: () => null,
  usePathname: () => '/',
  useRouter: () => ({ replace() {}, push() {}, refresh() {} }),
  redirect: () => undefined,
  getPathname: () => '/',
}));

const home = await import('@/app/[locale]/(site)/page');
const notFound = await import('@/app/[locale]/(site)/introuvable/page');

function titleOf(meta: Metadata): string {
  const t = meta.title;
  if (typeof t === 'string') return t;
  if (t && typeof t === 'object' && 'absolute' in t && t.absolute)
    return t.absolute;
  throw new Error(`unexpected title: ${JSON.stringify(t)}`);
}

async function homeTitle(locale: string) {
  return titleOf(
    await home.generateMetadata({ params: Promise.resolve({ locale }) }),
  );
}

describe('Titre de l’accueil (SEO-005)', () => {
  it('ne se réduit pas au nom du site', async () => {
    for (const locale of routing.locales)
      expect(await homeTitle(locale)).not.toBe(SITE_NAME);
  });

  it('commence par le nom du site, sans le répéter par le gabarit', async () => {
    for (const locale of routing.locales) {
      const title = await homeTitle(locale);
      expect(title.startsWith(SITE_NAME)).toBe(true);
      expect(title.split(SITE_NAME)).toHaveLength(2);
    }
  });

  it('diffère d’une langue à l’autre', async () => {
    const titles = await Promise.all(routing.locales.map(homeTitle));
    expect(new Set(titles).size).toBe(routing.locales.length);
  });

  it('reste sous 60 caractères', async () => {
    for (const locale of routing.locales)
      expect((await homeTitle(locale)).length).toBeLessThanOrEqual(60);
  });
});

describe('Titre du 404 rendu par la frontière not-found (SEO-005)', () => {
  // A 404 response (the proxy's rewrite with status 404, or `notFound()`)
  // renders the `not-found` boundary, and Next then reads the metadata of
  // that boundary — not the page's. Without its own, the 404 showed the
  // layout default, the bare site name.
  it('porte « page introuvable » dans la langue de la requête', async () => {
    const boundary = await import('@/app/[locale]/(site)/not-found');
    for (const locale of routing.locales) {
      const messages = (await import(`@/messages/${locale}.json`)).default;
      const meta = await boundary.generateMetadata({
        params: Promise.resolve({ locale }),
      });
      expect(meta.title).toBe(messages.errors.notFoundTitle);
      expect(meta.robots).toEqual({ index: false, follow: true });
    }
  });
});

describe('Titre de la page introuvable (SEO-005)', () => {
  it('annonce « page introuvable » dans la langue, pas le seul nom du site', async () => {
    for (const locale of routing.locales) {
      const meta = await notFound.generateMetadata({
        params: Promise.resolve({ locale }),
      });
      expect(meta.title).toBeTruthy();
      expect(meta.title).not.toBe(SITE_NAME);
    }
  });
});
