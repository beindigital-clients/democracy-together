// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect, afterEach } from 'vitest';
import {
  render,
  screen,
  cleanup,
  fireEvent,
  act,
} from '@testing-library/react';
import { ScrollableRegion } from '@/components/ui/scrollable-region';

afterEach(cleanup);

// QA 09/12, VIS-003 and VIS-004: on a phone the tables inside a
// `ScrollableRegion` were cut at the edge with nothing saying the area
// scrolls, and in the back office the titles broke letter by letter.
//
// happy-dom does no layout: `scrollWidth`, `clientWidth` and `scrollLeft` are
// set by hand below, and the test reads the CONTRACT — an edge hint that
// shows while there is more to see on that side, and hides at the end.

function setBox(
  el: HTMLElement,
  box: { scrollWidth: number; clientWidth: number; scrollLeft?: number },
) {
  Object.defineProperty(el, 'scrollWidth', {
    configurable: true,
    value: box.scrollWidth,
  });
  Object.defineProperty(el, 'clientWidth', {
    configurable: true,
    value: box.clientWidth,
  });
  Object.defineProperty(el, 'scrollLeft', {
    configurable: true,
    writable: true,
    value: box.scrollLeft ?? 0,
  });
}

function hints(container: HTMLElement) {
  const start = container.querySelector('[data-scroll-hint="start"]');
  const end = container.querySelector('[data-scroll-hint="end"]');
  expect(start).not.toBeNull();
  expect(end).not.toBeNull();
  return {
    start: start!.getAttribute('data-visible'),
    end: end!.getAttribute('data-visible'),
  };
}

function renderRegion() {
  const { container } = render(
    <ScrollableRegion label="Historique">
      <table>
        <tbody>
          <tr>
            <td>Une ligne</td>
          </tr>
        </tbody>
      </table>
    </ScrollableRegion>,
  );
  return {
    container,
    region: screen.getByRole('region', { name: 'Historique' }),
  };
}

describe('ScrollableRegion — indice de défilement (VIS-004)', () => {
  it('reste une zone nommée et atteignable au clavier', () => {
    const { region } = renderRegion();
    expect(region.getAttribute('tabindex')).toBe('0');
    expect(region.className).toContain('overflow-x-auto');
  });

  it('les indices sont décoratifs : masqués aux technologies d’assistance', () => {
    const { container } = renderRegion();
    for (const hint of container.querySelectorAll('[data-scroll-hint]')) {
      expect(hint.getAttribute('aria-hidden')).toBe('true');
    }
  });

  it('sans débordement, aucun indice', () => {
    const { container, region } = renderRegion();
    setBox(region, { scrollWidth: 300, clientWidth: 300 });
    fireEvent.scroll(region);
    expect(hints(container)).toEqual({ start: 'false', end: 'false' });
  });

  it('un tableau qui déborde montre l’indice de fin, puis le cache une fois au bout', () => {
    const { container, region } = renderRegion();
    setBox(region, { scrollWidth: 800, clientWidth: 300 });
    fireEvent.scroll(region);
    expect(hints(container)).toEqual({ start: 'false', end: 'true' });

    act(() => {
      region.scrollLeft = 200;
    });
    fireEvent.scroll(region);
    expect(hints(container)).toEqual({ start: 'true', end: 'true' });

    act(() => {
      region.scrollLeft = 500;
    });
    fireEvent.scroll(region);
    expect(hints(container)).toEqual({ start: 'true', end: 'false' });
  });

  it('en arabe (RTL), un scrollLeft négatif compte comme un défilement vers la fin', () => {
    const { container, region } = renderRegion();
    setBox(region, { scrollWidth: 800, clientWidth: 300, scrollLeft: -500 });
    fireEvent.scroll(region);
    expect(hints(container)).toEqual({ start: 'true', end: 'false' });
  });

  it('les indices sont placés en propriétés logiques (début / fin), pas gauche / droite', () => {
    const { container } = renderRegion();
    const start = container.querySelector('[data-scroll-hint="start"]')!;
    const end = container.querySelector('[data-scroll-hint="end"]')!;
    expect(start.className).toContain('start-0');
    expect(end.className).toContain('end-0');
  });
});

// The back-office tables are read on a phone too (VIS-003): each one keeps a
// minimum width, so its columns stay legible and the area scrolls, instead of
// squeezing the table into 358 px. Checked on the source, where the table is
// written right inside its `ScrollableRegion`.
const BACK_OFFICE_TABLE_FILES = [
  'src/app/[locale]/(app)/admin/contenus/replays/page.tsx',
  'src/app/[locale]/(app)/admin/contenus/evenements/page.tsx',
  'src/app/[locale]/(app)/admin/evenements/page.tsx',
  'src/app/[locale]/(app)/admin/utilisateurs/page.tsx',
  'src/app/[locale]/(app)/admin/journal/page.tsx',
  'src/components/payments/admin-finances.tsx',
  'src/components/payments/admin-plans.tsx',
  'src/components/admin/cloud/cloud-guests.tsx',
  'src/components/admin/cloud/cloud-journal.tsx',
];

describe('Tableaux du back-office — largeur minimale (VIS-003)', () => {
  for (const file of BACK_OFFICE_TABLE_FILES) {
    it(`${file} : chaque tableau défilant garde une largeur minimale`, () => {
      const source = readFileSync(join(process.cwd(), file), 'utf8');
      const tables = [
        ...source.matchAll(
          /<ScrollableRegion[^>]*>\s*<table[^>]*className="([^"]*)"/g,
        ),
      ];
      expect(tables.length).toBeGreaterThan(0);
      for (const [, classes] of tables) {
        expect(classes).toMatch(/\bmin-w-\[\d+px\]/);
      }
    });
  }
});

describe('ScrollableRegion — mots entiers dans un tableau qui défile (VIS-003)', () => {
  it('neutralise la coupure en milieu de mot des cellules (`wrap-anywhere`)', () => {
    // Inside an area that scrolls, `overflow-wrap: anywhere` lets a column
    // shrink to one letter ("IA géné rativ e"): the area scrolls instead.
    const { region } = renderRegion();
    expect(region.className).toContain('[&_.wrap-anywhere]:wrap-break-word');
  });
});
