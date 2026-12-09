// @vitest-environment happy-dom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import fr from '@/messages/fr.json';

// INT-018 (pre-launch QA, 09/12): a "friend" account (visitor rank) saw
// "Candidater : QA-Appel local" on "Mes candidatures aux appels"; the page it
// led to only said "Adhérez au réseau pour proposer un projet collaboratif…".
// An account that cannot apply now reads why BEFORE any click, with the way
// to become eligible (the membership page), and the call's public page.

afterEach(cleanup);

const convex = vi.hoisted(() => ({ queries: new Map<string, unknown>() }));

vi.mock('convex/react', async () => {
  const { getFunctionName } = await import('convex/server');
  return {
    useQuery: (ref: unknown) =>
      convex.queries.get(getFunctionName(ref as never)),
  };
});

const { MyCallApplications } =
  await import('@/components/projects/my-applications');

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.now();

const openCall = {
  _id: 'c1',
  slug: 'qa-appel-local',
  title: 'QA-Appel local',
  summary: 'Soutenir des projets de recherche-action sur la participation.',
  timeZone: 'UTC',
  fundAmount: 5000,
  fundCurrency: 'EUR',
  themes: [],
  languages: ['fr'],
  criteria: [],
  requiredDocuments: [],
  opensAt: NOW - DAY,
  closesAt: NOW + 30 * DAY,
};

function renderPage(role: string) {
  convex.queries.set('users:current', { _id: 'u1', role });
  convex.queries.set('projectCalls:myCallApplications', []);
  convex.queries.set('projectCalls:listPublicCalls', [openCall]);
  render(
    <NextIntlClientProvider locale="fr" messages={fr} timeZone="UTC">
      <MyCallApplications />
    </NextIntlClientProvider>,
  );
}

describe('Mes candidatures : qui peut candidater (INT-018)', () => {
  it('un visiteur ne voit pas « Candidater », mais la raison et le chemin pour adhérer', () => {
    renderPage('visiteur');
    expect(
      screen.queryByRole('link', { name: 'Candidater : QA-Appel local' }),
    ).toBeNull();
    expect(document.body.textContent).toContain(fr.projects.gateBody);
    expect(
      screen
        .getByRole('link', { name: fr.projects.gateJoin })
        .getAttribute('href'),
    ).toBe('/fr/adhesion');
    // The call stays visible, as a link to its public page.
    expect(
      screen.getByRole('link', { name: 'QA-Appel local' }).getAttribute('href'),
    ).toBe('/fr/appels-a-projets/qa-appel-local');
  });

  it('un membre garde « Candidater »', () => {
    renderPage('membre');
    expect(
      screen
        .getByRole('link', { name: 'Candidater : QA-Appel local' })
        .getAttribute('href'),
    ).toBe('/fr/espace-membre/projets/qa-appel-local');
    expect(document.body.textContent).not.toContain(fr.projects.gateBody);
  });
});
