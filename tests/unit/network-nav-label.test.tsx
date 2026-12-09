// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import fr from '@/messages/fr.json';
import en from '@/messages/en.json';
import es from '@/messages/es.json';
import pt from '@/messages/pt.json';
import ar from '@/messages/ar.json';

// THE MENU SAYS WHERE IT GOES (QA INT-005).
//
// "Membres" in the header and the phone menu opened /le-reseau, the page of
// the member THINK TANKS ("Le réseau des think tanks"), while the member
// area offered "Annuaire des personnes" for the people. The entry now bears
// the name of its page ("Le réseau"), in the header, the phone menu (both
// read `nav.network`) and the footer, which did not link the page at all.

afterEach(cleanup);

vi.mock('@/i18n/navigation', () => ({
  Link: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
  usePathname: () => '/',
}));

const { SiteFooter } = await import('@/components/layout/site-footer');

const LOCALES = [
  ['fr', fr],
  ['en', en],
  ['es', es],
  ['pt', pt],
  ['ar', ar],
] as const;

describe.each(LOCALES)('entrée « réseau » (%s)', (_, m) => {
  it('porte le nom de la page d’arrivée, pas celui des personnes', () => {
    expect(m.nav.network).toBe(m.directory.eyebrow);
    expect(m.nav.network).not.toBe(m.member.navPeople);
  });
});

describe('pied de page', () => {
  it('mène aussi à /le-reseau, sous le même libellé', () => {
    render(
      <NextIntlClientProvider locale="fr" messages={fr}>
        <SiteFooter />
      </NextIntlClientProvider>,
    );
    const link = screen.getByRole('link', { name: fr.nav.network });
    expect(link.getAttribute('href')).toBe('/le-reseau');
  });
});
