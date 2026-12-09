// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { Command, CommandInput } from '@/components/ui/command';

// VIS-009 (QA 09/12): at 390 px, the search fields of /bibliotheque,
// /evenements and /recherche shared their row with the submit button and
// cut the placeholder ("Rechercher un titre, un a"); in the header's search
// dialog, the typed text touched the field's (inset) focus outline.
// happy-dom measures no layout: the test checks the contract that prevents
// both — below `sm` the field takes the full row (the button goes under it),
// and the dialog's input keeps an inline padding.

afterEach(cleanup);

const read = (...p: string[]) =>
  readFileSync(join(process.cwd(), 'src', 'app', '[locale]', ...p), 'utf8');

// The class list of the element that holds the search <Input> and its
// submit button: the nearest opening tag before `<Input`.
function searchRow(src: string): string {
  const at = src.indexOf('type="search"');
  const input = src.lastIndexOf('<Input', at);
  const before = src.slice(0, input);
  const open = Math.max(
    before.lastIndexOf('<form'),
    before.lastIndexOf('<div'),
  );
  return /className="([^"]*)"/.exec(src.slice(open, input))?.[1] ?? '';
}

describe('Champs de recherche (VIS-009)', () => {
  for (const page of ['bibliotheque', 'evenements', 'recherche']) {
    it(`/${page} : sur mobile, le champ prend toute la ligne`, () => {
      const row = searchRow(read(page, 'page.tsx'));
      expect(row).toMatch(/\bflex-col\b/);
      expect(row).toMatch(/\bsm:flex-row\b/);
    });
  }

  it('la recherche de l’en-tête garde une marge intérieure dans le champ', () => {
    render(
      <Command>
        <CommandInput placeholder="Rechercher" />
      </Command>,
    );
    const input = document.querySelector('[data-slot="command-input"]')!;
    expect(input.className).toMatch(/\bpx-\d|\bps-\d/);
  });
});
