// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import fr from '@/messages/fr.json';

// INT-023 (QA 09/12): on /fr/parcours and /fr/parcours/[slug], the path
// cards and the step titles were <h3> right under the page's <h1> (axe
// heading-order). They are <h2> on those pages; /boite-a-outils, where the
// path list sits under its own <h2>, keeps <h3>. The look does not change:
// h2 and h3 share the same base style and the classes stay.

afterEach(cleanup);

const convex = vi.hoisted(() => ({ queries: new Map<string, unknown>() }));

vi.mock('convex/react', async () => {
  const { getFunctionName } = await import('convex/server');
  return {
    useQuery: (ref: unknown, args: unknown) =>
      args === 'skip'
        ? undefined
        : convex.queries.get(getFunctionName(ref as never)),
    useMutation: () => async () => null,
  };
});

const { PathList } = await import('@/components/toolbox/toolbox-catalog');
const { PathSteps } = await import('@/components/toolbox/path-steps');

const wrap = (node: ReactNode) =>
  render(
    <NextIntlClientProvider locale="fr" messages={fr} timeZone="UTC">
      {node}
    </NextIntlClientProvider>,
  );

const card = {
  _id: 'p1',
  slug: 'qa-parcours-de-test',
  title: 'QA-Parcours de test',
  summary: 'Parcours de recette.',
  language: 'fr',
  level: 'debutant',
  steps: 2,
};

const path = {
  ...card,
  themes: [],
  status: 'published',
  stepList: [
    { _id: 's1', order: 1, title: 'Découvrir', url: '/boite-a-outils' },
    { _id: 's2', order: 2, title: 'Parcourir', url: '/bibliotheque' },
  ],
} as never;

const page = (...p: string[]) =>
  readFileSync(join(process.cwd(), 'src/app/[locale]', ...p), 'utf8');

describe('Parcours — hiérarchie des titres (INT-023)', () => {
  it('/parcours : les cartes de parcours sont des h2 sous le h1', () => {
    convex.queries.set('toolbox:listPaths', [card]);
    wrap(<PathList headingLevel="h2" />);
    const h = screen.getByRole('heading', { name: 'QA-Parcours de test' });
    expect(h.tagName).toBe('H2');
    expect(page('parcours', 'page.tsx')).toMatch(
      /<PathList\s+headingLevel="h2"\s*\/>/,
    );
  });

  it('/boite-a-outils : la liste, sous son propre h2, garde des h3', () => {
    convex.queries.set('toolbox:listPaths', [card]);
    wrap(<PathList />);
    const h = screen.getByRole('heading', { name: 'QA-Parcours de test' });
    expect(h.tagName).toBe('H3');
  });

  it('/parcours/[slug] : les étapes sont des h2 sous le h1', () => {
    convex.queries.set('users:current', null);
    wrap(<PathSteps path={path} />);
    const steps = screen.getAllByRole('heading');
    expect(steps.length).toBe(2);
    for (const h of steps) expect(h.tagName).toBe('H2');
  });
});
