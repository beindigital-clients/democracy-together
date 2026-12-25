import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createTranslator, type AbstractIntlMessages } from 'next-intl';

// SEO-001 — an event page without a standfirst reused the meta description
// of the events LIST ("Un sommet mondial annuel à Paris…"): every such page
// served the same description. Each page must describe its own event.

const loadEvent = vi.fn();
vi.mock('@/lib/contenus/load', () => ({
  loadEvent: (...args: unknown[]) => loadEvent(...args),
}));

// The real translator, fed with the real message files: a key missing in one
// language fails here, not in production.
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

const { generateMetadata } =
  await import('@/app/[locale]/(site)/evenements/[slug]/page');
const { getEventsLabels } = await import('@/lib/events-content');

function serveEvent(event: Record<string, unknown>) {
  loadEvent.mockResolvedValue({
    event: {
      slug: 'webinaire-gouvernance-plateformes',
      title: 'Gouverner les plateformes numériques',
      place: 'En ligne',
      lead: null,
      y: 2027,
      mo: 3,
      d: 18,
      ...event,
    },
    others: [],
    full: false,
    replayUrl: null,
    source: 'code',
  });
}

function meta(locale: string) {
  return generateMetadata({
    params: Promise.resolve({
      locale,
      slug: 'webinaire-gouvernance-plateformes',
    }),
  });
}

describe('evenements/[slug] — meta description propre à chaque événement', () => {
  beforeEach(() => loadEvent.mockReset());

  it('sans chapô, ne reprend PAS la description de la liste des événements', async () => {
    for (const locale of ['fr', 'en', 'es', 'pt', 'ar'] as const) {
      serveEvent({});
      const { description } = await meta(locale);
      expect(description).not.toBe(getEventsLabels(locale).hero.lead);
    }
  });

  it('sans chapô, décrit l’événement : titre, date et lieu', async () => {
    serveEvent({});
    const { description } = await meta('fr');
    expect(description).toContain('Gouverner les plateformes numériques');
    expect(description).toContain('18 mars 2027');
    expect(description).toContain('En ligne');
  });

  it('deux événements sans chapô ont deux descriptions différentes', async () => {
    serveEvent({});
    const a = (await meta('fr')).description;
    serveEvent({ title: 'Atelier de Dakar', place: 'Dakar', d: 20 });
    const b = (await meta('fr')).description;
    expect(a).not.toBe(b);
  });

  it('garde le chapô de l’événement quand il existe', async () => {
    serveEvent({ lead: 'Un chapô saisi dans le back-office.' });
    expect((await meta('fr')).description).toBe(
      'Un chapô saisi dans le back-office.',
    );
  });

  it('reste sous 160 caractères, même avec un titre très long', async () => {
    serveEvent({ title: 'Un titre '.repeat(30).trim() });
    const { description } = await meta('fr');
    expect(String(description).length).toBeLessThanOrEqual(160);
  });
});
