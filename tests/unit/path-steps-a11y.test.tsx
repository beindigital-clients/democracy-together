// @vitest-environment happy-dom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import fr from '@/messages/fr.json';

// QA retest of V-06: on a learning path, the "step done" checkboxes had no
// accessible name in Chrome. The step title sat next to the checkbox inside a
// <label>, which does not name a button-based (Radix) checkbox.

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

const { PathSteps } = await import('@/components/toolbox/path-steps');

const path = {
  _id: 'p1',
  slug: 'qa-parcours-de-test',
  title: 'QA-Parcours de test',
  summary: 'Parcours de recette.',
  language: 'fr',
  level: 'debutant',
  themes: [],
  status: 'published',
  stepList: [
    {
      _id: 's1',
      order: 1,
      title: 'Découvrir la boîte à outils',
      url: '/boite-a-outils',
    },
    {
      _id: 's2',
      order: 2,
      title: 'Parcourir la bibliothèque',
      url: '/bibliotheque',
    },
  ],
} as never;

describe('Étapes d’un parcours suivi', () => {
  it('nomme chaque case par le titre de son étape', () => {
    convex.queries.set('users:current', { _id: 'u1', role: 'visiteur' });
    convex.queries.set('toolbox:myPathProgress', {
      enrollmentId: 'e1',
      doneStepIds: ['s1'],
    });
    render(
      <NextIntlClientProvider locale="fr" messages={fr} timeZone="UTC">
        <PathSteps path={path} />
      </NextIntlClientProvider>,
    );

    const first = screen.getByRole('checkbox', {
      name: 'Étape 1 — Découvrir la boîte à outils',
    });
    expect(first.getAttribute('aria-checked')).toBe('true');
    // Chrome ignores the wrapping <label> for this checkbox, so the name must
    // come from an explicit link to the step title.
    const labelId = first.getAttribute('aria-labelledby');
    expect(labelId && document.getElementById(labelId)?.textContent).toBe(
      'Étape 1 — Découvrir la boîte à outils',
    );
    expect(
      screen.getByRole('checkbox', {
        name: 'Étape 2 — Parcourir la bibliothèque',
      }),
    ).toBeTruthy();
  });
});
