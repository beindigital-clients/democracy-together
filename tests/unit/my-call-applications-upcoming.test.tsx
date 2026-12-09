// @vitest-environment happy-dom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import fr from '@/messages/fr.json';

// QA M-14: a call published with an opening date in the future was invisible on
// the member's "Mes candidatures" page, which listed open calls only. The page
// now lists upcoming calls too, with their opening date.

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

const baseCall = {
  summary: 'Soutenir des projets de recherche-action sur la participation.',
  timeZone: 'UTC',
  fundAmount: 5000,
  fundCurrency: 'EUR',
  themes: [],
  languages: ['fr'],
  criteria: [],
  requiredDocuments: [],
};

function renderPage(calls: unknown[]) {
  convex.queries.set('users:current', { _id: 'u1', role: 'membre' });
  convex.queries.set('projectCalls:myCallApplications', []);
  convex.queries.set('projectCalls:listPublicCalls', calls);
  render(
    <NextIntlClientProvider locale="fr" messages={fr} timeZone="UTC">
      <MyCallApplications />
    </NextIntlClientProvider>,
  );
}

describe('Mes candidatures : appels à venir', () => {
  it('montre un appel publié qui n’est pas encore ouvert, avec sa date d’ouverture', () => {
    renderPage([
      {
        ...baseCall,
        _id: 'c1',
        slug: 'qa-appel-test',
        title: 'qa-appel test',
        opensAt: NOW + DAY,
        closesAt: NOW + 30 * DAY,
      },
    ]);
    const upcoming = screen.getByRole('region', { name: 'Appels à venir' });
    expect(upcoming.textContent).toContain('qa-appel test');
    expect(upcoming.textContent).toContain('Ouverture le');
    expect(screen.getByText('Aucun appel ouvert en ce moment.')).toBeTruthy();
  });

  it('n’affiche pas la section quand aucun appel n’est à venir', () => {
    renderPage([]);
    expect(screen.queryByRole('region', { name: 'Appels à venir' })).toBeNull();
  });
});
