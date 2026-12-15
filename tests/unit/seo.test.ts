import { describe, it, expect } from 'vitest';
import {
  SITE_NAME,
  SITE_URL,
  ORGANIZATION_ID,
  openGraphLocale,
  alternateOpenGraphLocales,
  organizationJsonLd,
  jsonLdScript,
  isoDay,
  eventJsonLd,
  articleJsonLd,
  publicationJsonLd,
  breadcrumbJsonLd,
  articleOpenGraph,
} from '@/lib/seo';
import { eventToIcs } from '@/lib/ics';
import { routing } from '@/i18n/routing';

// F-03 — sharing metadata and structured data.
//
// Measured before the fix: zero Open Graph tags, zero Twitter Cards, zero
// JSON-LD on the 48 public pages. This module carries what pages do not have
// to rewrite; this file holds it to its promises.

describe('Étiquettes de langue Open Graph', () => {
  it('rend une étiquette TERRITORIALISÉE, pas un code court', () => {
    // `fr` is not a valid Open Graph value: the specification expects
    // language_TERRITORY. Serving `fr` amounts to serving nothing.
    expect(openGraphLocale('fr')).toBe('fr_FR');
    expect(openGraphLocale('en')).toBe('en_US');
  });

  it('rend `undefined` pour une locale inconnue plutôt qu’une valeur inventée', () => {
    // We do not guess the territory of a language we do not serve: `de`
    // could be de_DE, de_AT or de_CH. The example was `pt` before
    // Portuguese became a site language — it now carries a
    // DECLARED tag (pt_PT), which the next test checks.
    expect(openGraphLocale('de')).toBeUndefined();
    expect(openGraphLocale('')).toBeUndefined();
  });

  it('couvre TOUTES les locales servies par le site', () => {
    // Evolution guard: adding a locale to `routing` without adding it here
    // would silently deprive it of og:locale. The test says so.
    for (const l of routing.locales) {
      expect(
        openGraphLocale(l),
        `og:locale manquant pour « ${l} »`,
      ).toBeTruthy();
    }
  });
});

describe('Locales alternées', () => {
  it('annonce les AUTRES langues, jamais la sienne', () => {
    expect(alternateOpenGraphLocales('fr')).toEqual([
      'en_US',
      'es_ES',
      'pt_PT',
      'ar_EG',
    ]);
    // Its own is absent from it, whatever language is queried: that is
    // the property that matters, and it is checked on all five at once
    // rather than on a hand-picked pair.
    for (const l of routing.locales) {
      expect(alternateOpenGraphLocales(l)).not.toContain(openGraphLocale(l));
    }
  });

  it('n’en compte jamais plus que le site n’a de langues', () => {
    expect(alternateOpenGraphLocales('fr')).toHaveLength(
      routing.locales.length - 1,
    );
  });

  it('écarte silencieusement une locale sans étiquette connue', () => {
    // An unknown locale must not produce an `undefined` in the array,
    // which would give `<meta property="og:locale:alternate" content="">`.
    for (const v of alternateOpenGraphLocales('fr')) {
      expect(typeof v).toBe('string');
      expect(v).not.toBe('');
    }
  });
});

describe('Données structurées — fiche Organization', () => {
  const fiche = organizationJsonLd('Une description du réseau.');

  it('porte le contexte et le type attendus par schema.org', () => {
    expect(fiche['@context']).toBe('https://schema.org');
    expect(fiche['@type']).toBe('Organization');
  });

  it('reprend le nom propre et l’URL du site', () => {
    expect(fiche.name).toBe(SITE_NAME);
    expect(fiche.url).toBe(SITE_URL);
  });

  it('reprend la description qu’on lui passe — donc traduite par l’appelant', () => {
    expect(fiche.description).toBe('Une description du réseau.');
    expect(organizationJsonLd('Another one.').description).toBe('Another one.');
  });

  it('pointe un logo en URL ABSOLUE', () => {
    // A relative path in JSON-LD is resolved by no search engine.
    expect(fiche.logo.startsWith('http')).toBe(true);
    expect(fiche.logo).toContain('/brand/');
  });

  it('ne déclare RIEN de plus que ce que le dépôt possède', () => {
    // A made-up postal address or social profile would be false
    // data served to search engines — worse than their absence. The list of keys
    // is therefore closed, and this test is what keeps it closed.
    expect(Object.keys(fiche).sort()).toEqual([
      '@context',
      '@id',
      '@type',
      'description',
      'logo',
      'name',
      'url',
    ]);
  });

  it('est sérialisable tel quel — c’est ainsi qu’il est posé dans le HTML', () => {
    expect(() => JSON.stringify(fiche)).not.toThrow();
    expect(JSON.parse(JSON.stringify(fiche))).toEqual(fiche);
  });
});

// --- P1 no. 4 of the action plan: PAGE entries -----------------------------
//
// `Organization` answered "who publishes"; what remained was to describe WHAT is
// published. Two builders, and a single rule governing them: an entry
// only declares what the page shows.

describe('Sérialisation d’un bloc JSON-LD', () => {
  // A news title is entered in the CMS: it is text we do not
  // control. This one closes the tag and opens a booby-trapped image.
  const TITRE_PIEGE = `Fin</script><img src=x onerror=alert(1)>`;
  const fiche = { '@type': 'Article', headline: TITRE_PIEGE };

  it('JSON.stringify SEUL laisse sortir du bloc — le témoin', () => {
    // Without this test, nothing says the protection serves any purpose.
    // It fails the day the threat disappears; until then, it shows it.
    expect(JSON.stringify(fiche)).toContain('</scr' + 'ipt');
  });

  it('n’émet JAMAIS la séquence qui fermerait la balise', () => {
    expect(jsonLdScript(fiche)).not.toContain('</scr' + 'ipt');
    expect(jsonLdScript(fiche)).not.toContain('<');
  });

  it('reste du JSON valide — le moteur reçoit la donnée intacte', () => {
    // `<` is a legal escape: the round trip must give back the `<`.
    expect(JSON.parse(jsonLdScript(fiche))).toEqual(fiche);
    expect(JSON.parse(jsonLdScript(fiche)).headline).toBe(TITRE_PIEGE);
  });

  it('n’abîme ni les accents ni les guillemets', () => {
    const v = { a: 'Événement « clé »', b: 'il a dit "oui"' };
    expect(JSON.parse(jsonLdScript(v))).toEqual(v);
  });
});

describe('Date d’un jour entier', () => {
  it('zéro-padde le mois et le jour', () => {
    expect(isoDay({ y: 2026, mo: 9, d: 3 })).toBe('2026-09-03');
    expect(isoDay({ y: 2026, mo: 11, d: 14 })).toBe('2026-11-14');
  });
});

describe('Données structurées — fiche Event', () => {
  const base = {
    name: 'Conférence inaugurale',
    slug: 'conference-inaugurale',
    locale: 'fr',
    description: 'Une journée pour fonder publiquement le réseau.',
    start: { y: 2026, mo: 11, d: 14 },
    placeName: 'Paris',
    inLanguage: ['fr', 'en'],
  };
  const fiche = eventJsonLd({ ...base, format: 'hybride' as const });

  it('porte le contexte et le type attendus par schema.org', () => {
    expect(fiche['@context']).toBe('https://schema.org');
    expect(fiche['@type']).toBe('Event');
  });

  it('pointe l’adresse ABSOLUE de la page de l’événement', () => {
    expect(fiche.url).toBe(`${SITE_URL}/fr/evenements/conference-inaugurale`);
  });

  it('commence ET finit le même jour — `endDate` de schema.org est INCLUSIVE', () => {
    expect(fiche.startDate).toBe('2026-11-14');
    expect(fiche.endDate).toBe('2026-11-14');
  });

  it('ne recopie PAS la fin de l’iCalendar, qui désigne le lendemain', () => {
    // The trap is real: the two formats describe the same whole day with
    // opposite conventions. This test holds both sides at once, so that
    // aligning one with the other turns red rather than drifting silently.
    const ics = eventToIcs({
      uid: 'x@democracy-together.org',
      start: base.start,
      title: base.name,
    });
    expect(ics).toContain('DTEND;VALUE=DATE:20261115');
    expect(fiche.endDate).toBe('2026-11-14');
  });

  it('traduit le format du dépôt en mode de participation schema.org', () => {
    expect(
      eventJsonLd({ ...base, format: 'presentiel' }).eventAttendanceMode,
    ).toBe('https://schema.org/OfflineEventAttendanceMode');
    expect(
      eventJsonLd({ ...base, format: 'en-ligne' }).eventAttendanceMode,
    ).toBe('https://schema.org/OnlineEventAttendanceMode');
    expect(fiche.eventAttendanceMode).toBe(
      'https://schema.org/MixedEventAttendanceMode',
    );
  });

  it('déclare un LIEU pour le présentiel, une adresse en ligne pour le distanciel', () => {
    const presentiel = eventJsonLd({ ...base, format: 'presentiel' }).location;
    expect(presentiel).toEqual({
      '@type': 'Place',
      name: 'Paris',
      address: { '@type': 'PostalAddress', addressLocality: 'Paris' },
    });

    // A webinar has `cityKey: 'online'`: its label ("En ligne") is not
    // a city, and serving it as a `Place` would be a made-up address.
    const enLigne = eventJsonLd({
      ...base,
      format: 'en-ligne',
      placeName: 'En ligne',
    }).location;
    expect(enLigne).toEqual({ '@type': 'VirtualLocation', url: fiche.url });
  });

  it('déclare les DEUX lieux pour un événement hybride', () => {
    expect(Array.isArray(fiche.location)).toBe(true);
    expect(
      (fiche.location as unknown[]).map(
        (l) => (l as { '@type': string })['@type'],
      ),
    ).toEqual(['Place', 'VirtualLocation']);
  });

  it('RÉFÉRENCE l’organisation du layout au lieu de la recopier', () => {
    expect(fiche.organizer).toEqual({ '@id': ORGANIZATION_ID });
    // The reference only holds if the targeted entry does carry this identifier.
    expect(organizationJsonLd('peu importe')['@id']).toBe(ORGANIZATION_ID);
  });

  it('omet les langues plutôt que d’émettre un tableau vide', () => {
    expect(
      eventJsonLd({ ...base, format: 'presentiel', inLanguage: [] }),
    ).not.toHaveProperty('inLanguage');
    expect(fiche.inLanguage).toEqual(['fr', 'en']);
  });

  it('ne déclare NI image, NI tarif, NI intervenant', () => {
    // The page serves the same photo of Paris for Dakar, its prices are fictitious
    // and its speakers belong to the same illustration set. The list is
    // closed, and this test is what keeps it closed.
    expect(Object.keys(fiche).sort()).toEqual([
      '@context',
      '@type',
      'description',
      'endDate',
      'eventAttendanceMode',
      'eventStatus',
      'inLanguage',
      'location',
      'name',
      'organizer',
      'startDate',
      'url',
    ]);
  });

  it('est sérialisable tel quel — c’est ainsi qu’il est posé dans le HTML', () => {
    expect(JSON.parse(jsonLdScript(fiche))).toEqual(fiche);
  });
});

describe('Données structurées — fiche Article', () => {
  const fiche = articleJsonLd({
    headline: 'Le réseau se dote d’une charte',
    slug: 'charte-du-reseau',
    locale: 'fr',
    description: 'Un chapô.',
    datePublished: '2026-09-17T08:30:00.000Z',
    inLanguage: 'fr',
  });

  it('porte le contexte et le type attendus par schema.org', () => {
    expect(fiche['@context']).toBe('https://schema.org');
    expect(fiche['@type']).toBe('Article');
  });

  it('désigne SA PROPRE page comme entité principale', () => {
    const url = `${SITE_URL}/fr/actualites/charte-du-reseau`;
    expect(fiche.url).toBe(url);
    expect(fiche.mainEntityOfPage).toEqual({ '@type': 'WebPage', '@id': url });
  });

  it('reprend la date de publication telle que le CMS la sert', () => {
    expect(fiche.datePublished).toBe('2026-09-17T08:30:00.000Z');
  });

  it('RÉFÉRENCE l’organisation comme éditeur', () => {
    expect(fiche.publisher).toEqual({ '@id': ORGANIZATION_ID });
  });

  it('omet le chapô absent plutôt que d’émettre une description vide', () => {
    // An article's excerpt is optional (`contentNews`).
    const sansChapo = articleJsonLd({
      headline: 'T',
      slug: 's',
      locale: 'fr',
      datePublished: '2026-01-01T00:00:00.000Z',
    });
    expect(sansChapo).not.toHaveProperty('description');
  });

  it('ne déclare NI auteur, NI image', () => {
    // An article has no author field: inventing one would be false data.
    // Nor an image: an entry describes what the page shows.
    expect(Object.keys(fiche).sort()).toEqual([
      '@context',
      '@type',
      'datePublished',
      'description',
      'headline',
      'inLanguage',
      'mainEntityOfPage',
      'publisher',
      'url',
    ]);
  });

  it('survit à un titre qui tente de sortir du bloc', () => {
    const piege = articleJsonLd({
      headline: `Fin</script><img src=x onerror=alert(1)>`,
      slug: 's',
      locale: 'fr',
      datePublished: '2026-01-01T00:00:00.000Z',
    });
    expect(jsonLdScript(piege)).not.toContain('<');
    expect(JSON.parse(jsonLdScript(piege)).headline).toBe(piege.headline);
  });
});

// SEO-002 — a library page served og:type "website" and no structured data
// beyond the site's Organization, whereas news pages already had Article.
describe('Données structurées — fiche publication de la bibliothèque', () => {
  const base = {
    headline: 'Réguler les plateformes, protéger le débat public',
    slug: 'reguler-plateformes-debat-public',
    locale: 'fr',
    description: 'Un résumé.',
    publishedAt: Date.UTC(2026, 8, 17),
    inLanguage: ['fr', 'en'],
    authors: ['Awa Diop', 'Jean Martin'],
    access: 'open' as const,
  };

  it('déclare un rapport comme `Report`', () => {
    expect(publicationJsonLd({ ...base, type: 'rapport' })['@type']).toBe(
      'Report',
    );
  });

  it('déclare les autres types comme `Article`', () => {
    for (const type of ['policy-brief', 'working-paper', 'note'] as const)
      expect(publicationJsonLd({ ...base, type })['@type']).toBe('Article');
  });

  it('désigne SA PROPRE page et référence l’organisation comme éditeur', () => {
    const fiche = publicationJsonLd({ ...base, type: 'note' });
    const url = `${SITE_URL}/fr/bibliotheque/reguler-plateformes-debat-public`;
    expect(fiche['@context']).toBe('https://schema.org');
    expect(fiche.url).toBe(url);
    expect(fiche.mainEntityOfPage).toEqual({ '@type': 'WebPage', '@id': url });
    expect(fiche.publisher).toEqual({ '@id': ORGANIZATION_ID });
  });

  it('nomme les auteurs affichés et date la publication en ISO 8601', () => {
    const fiche = publicationJsonLd({ ...base, type: 'note' });
    expect(fiche.author).toEqual([
      { '@type': 'Person', name: 'Awa Diop' },
      { '@type': 'Person', name: 'Jean Martin' },
    ]);
    expect(fiche.datePublished).toBe('2026-09-17T00:00:00.000Z');
  });

  it('dit si la publication est en accès libre', () => {
    expect(
      publicationJsonLd({ ...base, type: 'note' }).isAccessibleForFree,
    ).toBe(true);
    expect(
      publicationJsonLd({ ...base, type: 'note', access: 'members' })
        .isAccessibleForFree,
    ).toBe(false);
  });

  it('survit à un titre qui tente de sortir du bloc', () => {
    const piege = publicationJsonLd({
      ...base,
      type: 'note',
      headline: 'Fin</script><img src=x onerror=alert(1)>',
    });
    expect(jsonLdScript(piege)).not.toContain('<');
  });
});

describe('Open Graph d’un article', () => {
  const og = articleOpenGraph({
    locale: 'fr',
    title: 'Un titre',
    description: 'Une description.',
    url: `${SITE_URL}/fr/bibliotheque/x`,
    publishedTime: '2026-09-17T00:00:00.000Z',
    authors: ['Awa Diop'],
  });

  it('pose og:type article', () => {
    expect(og.type).toBe('article');
  });

  it('reprend ce que le layout pose, car Next REMPLACE le bloc openGraph', () => {
    // Next merges metadata shallowly: a page's `openGraph` replaces the
    // layout's whole block, site name and locales included.
    expect(og.siteName).toBe(SITE_NAME);
    expect(og.locale).toBe('fr_FR');
    expect(og.alternateLocale).toEqual(alternateOpenGraphLocales('fr'));
  });

  it('porte le titre, la description et l’adresse de SA page', () => {
    expect(og.title).toBe('Un titre');
    expect(og.description).toBe('Une description.');
    expect(og.url).toBe(`${SITE_URL}/fr/bibliotheque/x`);
    expect(og.publishedTime).toBe('2026-09-17T00:00:00.000Z');
    expect(og.authors).toEqual(['Awa Diop']);
  });
});

describe("Fil d'Ariane (BreadcrumbList)", () => {
  it('numérote les niveaux depuis 1 et donne une URL absolue par langue', () => {
    const list = breadcrumbJsonLd('en', [
      { name: 'Home', path: '' },
      { name: 'Library', path: 'bibliotheque' },
      { name: 'A report', path: 'bibliotheque/a-report' },
    ]);
    expect(list['@type']).toBe('BreadcrumbList');
    expect(list.itemListElement.map((i) => i.position)).toEqual([1, 2, 3]);
    expect(list.itemListElement.map((i) => i.item)).toEqual([
      `${SITE_URL}/en`,
      `${SITE_URL}/en/bibliotheque`,
      `${SITE_URL}/en/bibliotheque/a-report`,
    ]);
  });
});
