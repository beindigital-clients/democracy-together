// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import fr from '@/messages/fr.json';
import en from '@/messages/en.json';
import es from '@/messages/es.json';
import pt from '@/messages/pt.json';
import ar from '@/messages/ar.json';

// HEADER MENU IN THREE SECTIONS (proposal A, 12/12). The eight links of the
// bar became three section buttons that open one panel holding every page,
// and KOHOP left the list for its own pill, with the round "K", always in
// the bar.

afterEach(cleanup);

let pathname = '/';
vi.mock('@/i18n/navigation', () => ({
  Link: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: ReactNode;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
  usePathname: () => pathname,
}));

const { NavLinks, NAV_GROUPS } = await import('@/components/layout/nav-links');

function renderNav(path = '/') {
  pathname = path;
  render(
    <NextIntlClientProvider locale="fr" messages={fr}>
      <NavLinks kohopLead={fr.kohopPublic.listLead} />
    </NextIntlClientProvider>,
  );
}

const SECTIONS = [
  fr.nav.groupAbout,
  fr.nav.groupPublications,
  fr.nav.groupNetworkLife,
];
const PAGES = [
  [fr.nav.about, '/a-propos'],
  [fr.nav.network, '/le-reseau'],
  [fr.nav.youth, '/jeunes'],
  [fr.nav.analyses, '/bibliotheque'],
  [fr.nav.barometer, '/barometre'],
  [fr.nav.news, '/actualites'],
  [fr.nav.events, '/evenements'],
] as const;

describe('header menu, desktop', () => {
  it('shows three closed sections and the KOHOP pill, no page link', () => {
    renderNav();
    for (const name of SECTIONS) {
      expect(
        screen.getByRole('button', { name }).getAttribute('aria-expanded'),
      ).toBe('false');
    }
    const kohop = screen.getByRole('link', { name: fr.nav.kohop });
    expect(kohop.getAttribute('href')).toBe('/kohop');
    // The round K is in the pill at every width.
    expect(kohop.querySelectorAll('img')).toHaveLength(2);
    expect(screen.queryByRole('link', { name: fr.nav.about })).toBeNull();
  });

  it('opens one panel with every page from any section', () => {
    renderNav();
    const publications = screen.getByRole('button', {
      name: fr.nav.groupPublications,
    });
    fireEvent.click(publications);
    expect(publications.getAttribute('aria-expanded')).toBe('true');
    for (const [name, href] of PAGES) {
      expect(screen.getByRole('link', { name }).getAttribute('href')).toBe(
        href,
      );
    }
    // The panel also carries the KOHOP card, a second way in.
    expect(screen.getByText(fr.kohopPublic.listLead)).toBeTruthy();
    expect(
      screen
        .getAllByRole('link')
        .filter((a) => a.getAttribute('href') === '/kohop'),
    ).toHaveLength(2);
  });

  it('closes on a second click of the same section', () => {
    renderNav();
    const about = screen.getByRole('button', { name: fr.nav.groupAbout });
    fireEvent.click(about);
    fireEvent.click(about);
    expect(about.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('link', { name: fr.nav.about })).toBeNull();
  });

  it('closes on Escape and gives the focus back to the section', () => {
    renderNav();
    const about = screen.getByRole('button', { name: fr.nav.groupAbout });
    fireEvent.click(about);
    const link = screen.getByRole('link', { name: fr.nav.network });
    link.focus();
    fireEvent.keyDown(link, { key: 'Escape' });
    expect(about.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(about);
  });

  it('leaves the focus on the KOHOP pill when Escape is pressed there', () => {
    renderNav();
    fireEvent.click(screen.getByRole('button', { name: fr.nav.groupAbout }));
    const pill = screen
      .getAllByRole('link')
      .find((a) => a.textContent === fr.nav.kohop && !a.closest('[id]'));
    pill!.focus();
    fireEvent.keyDown(pill!, { key: 'Escape' });
    expect(
      screen
        .getByRole('button', { name: fr.nav.groupAbout })
        .getAttribute('aria-expanded'),
    ).toBe('false');
    expect(document.activeElement).toBe(pill);
  });

  it('closes when the page changes, back/forward included', () => {
    pathname = '/';
    const view = render(
      <NextIntlClientProvider locale="fr" messages={fr}>
        <NavLinks kohopLead={fr.kohopPublic.listLead} />
      </NextIntlClientProvider>,
    );
    const about = screen.getByRole('button', { name: fr.nav.groupAbout });
    fireEvent.click(about);
    pathname = '/a-propos';
    view.rerender(
      <NextIntlClientProvider locale="fr" messages={fr}>
        <NavLinks kohopLead={fr.kohopPublic.listLead} />
      </NextIntlClientProvider>,
    );
    expect(about.getAttribute('aria-expanded')).toBe('false');
  });

  it('marks the current page and its section', () => {
    renderNav('/bibliotheque/etat-democratie');
    const publications = screen.getByRole('button', {
      name: fr.nav.groupPublications,
    });
    expect(publications.dataset.current).toBe('true');
    expect(
      screen.getByRole('button', { name: fr.nav.groupAbout }).dataset.current,
    ).toBeUndefined();
    fireEvent.click(publications);
    expect(
      screen
        .getByRole('link', { name: fr.nav.analyses })
        .getAttribute('aria-current'),
    ).toBe('page');
    expect(
      screen
        .getByRole('link', { name: fr.nav.barometer })
        .getAttribute('aria-current'),
    ).toBeNull();
  });

  it('marks the KOHOP pill on the KOHOP pages', () => {
    renderNav('/kohop/charte');
    expect(
      screen
        .getByRole('link', { name: fr.nav.kohop })
        .getAttribute('aria-current'),
    ).toBe('page');
  });
});

describe.each([
  ['fr', fr],
  ['en', en],
  ['es', es],
  ['pt', pt],
  ['ar', ar],
] as const)('section labels (%s)', (_, m) => {
  it('exist for every section and page of NAV_GROUPS', () => {
    const nav = m.nav as Record<string, string>;
    for (const group of NAV_GROUPS) {
      expect(nav[group.key]).toBeTruthy();
      for (const item of group.items) expect(nav[item.key]).toBeTruthy();
    }
  });

  it('are three distinct names, none equal to a page name', () => {
    const sections = [
      m.nav.groupAbout,
      m.nav.groupPublications,
      m.nav.groupNetworkLife,
    ];
    expect(new Set(sections).size).toBe(3);
    const pages = [
      m.nav.about,
      m.nav.network,
      m.nav.youth,
      m.nav.analyses,
      m.nav.barometer,
      m.nav.news,
      m.nav.events,
    ];
    for (const s of sections) expect(pages).not.toContain(s);
  });
});
