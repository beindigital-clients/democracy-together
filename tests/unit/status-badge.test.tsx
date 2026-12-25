// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { StatusBadge, STATUS_VARIANT } from '@/components/ui/status-badge';

// VIS-011 (QA 09/12): the same manuscript read "À décider" in a rounded,
// sentence-case pill on "Mes textes" and "À DÉCIDER" in monospace capitals
// on "Revue KOHOP"; "Brouillon" vs "BROUILLON". One component and one
// status-to-colour mapping now serve every member-area list.

afterEach(cleanup);

const read = (...p: string[]) =>
  readFileSync(join(process.cwd(), 'src', ...p), 'utf8');

describe('Badges de statut — un seul composant (VIS-011)', () => {
  it('un même statut a la même forme et la même couleur partout', () => {
    render(
      <>
        <StatusBadge circuit="kohop" status="decision">
          A
        </StatusBadge>
        <StatusBadge circuit="kohop" status="decision">
          B
        </StatusBadge>
      </>,
    );
    expect(screen.getByText('A').className).toBe(
      screen.getByText('B').className,
    );
    // The data-label shape: monospace capitals.
    expect(screen.getByText('A').className).toMatch(/font-mono/);
    expect(screen.getByText('A').className).toMatch(/uppercase/);
  });

  it('« publié » a la même couleur dans les trois circuits', () => {
    expect(STATUS_VARIANT.library.published).toBe(
      STATUS_VARIANT.kohop.published,
    );
    expect(STATUS_VARIANT.tribune.published).toBe(
      STATUS_VARIANT.kohop.published,
    );
    expect(STATUS_VARIANT.library.draft).toBe(STATUS_VARIANT.kohop.draft);
    expect(STATUS_VARIANT.library.pending).toBe(STATUS_VARIANT.tribune.pending);
  });

  it('un statut inconnu reste neutre', () => {
    render(
      <StatusBadge circuit="library" status="inconnu">
        X
      </StatusBadge>,
    );
    expect(screen.getByText('X').getAttribute('data-variant')).toBe('default');
  });

  it('les écrans de l’espace membre passent par StatusBadge, sans table locale', () => {
    const files = [
      ['app', '[locale]', '(app)', 'espace-membre', 'textes', 'page.tsx'],
      [
        'app',
        '[locale]',
        '(app)',
        'espace-membre',
        'contributions',
        'page.tsx',
      ],
      [
        'app',
        '[locale]',
        '(app)',
        'espace-membre',
        'contributions',
        '[id]',
        'page.tsx',
      ],
      ['components', 'kohop', 'stage-badge.tsx'],
      ['components', 'tribune', 'my-posts.tsx'],
      ['components', 'member', 'publications-table.tsx'],
    ];
    for (const f of files) {
      const src = read(...f);
      expect(src, f.join('/')).toContain('<StatusBadge');
      expect(src, f.join('/')).not.toMatch(/Record<\w+, BadgeVariant>/);
    }
  });
});
