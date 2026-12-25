// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { FilePicker } from '@/components/ui/file-picker';
import fr from '@/messages/fr.json';
import en from '@/messages/en.json';
import es from '@/messages/es.json';
import pt from '@/messages/pt.json';
import ar from '@/messages/ar.json';

// VIS-015 (QA 09/12): the CV field of /fr/cercle and the file field of
// /fr/admin/contenus/medias were the browser's own control — "Choose File /
// No file chosen", in the BROWSER's language, the one off-brand element of
// the form. The native input is kept (keyboard, validation, `required`) but
// visually hidden; a styled, localized button and the chosen file's name
// stand in for it.

afterEach(cleanup);

describe('Sélecteur de fichier stylé (VIS-015)', () => {
  it('affiche un bouton et un état traduits, et cache le contrôle natif', () => {
    render(
      <FilePicker
        id="cv"
        chooseLabel="Choisir un fichier"
        emptyLabel="Aucun fichier choisi"
        fileName={null}
      />,
    );
    const input = document.querySelector('input[type="file"]')!;
    expect(input.className).toMatch(/\bsr-only\b/);
    const button = screen.getByText('Choisir un fichier').closest('label')!;
    // The label WRAPS the input: clicking it opens the file dialog.
    expect(button.contains(input)).toBe(true);
    expect(screen.getByText('Aucun fichier choisi')).toBeTruthy();
  });

  it('montre le nom du fichier choisi, relié au champ', () => {
    render(
      <FilePicker
        id="cv"
        aria-describedby="cv-hint"
        chooseLabel="Choisir un fichier"
        emptyLabel="Aucun fichier choisi"
        fileName="mon-cv.pdf"
      />,
    );
    const name = screen.getByText('mon-cv.pdf');
    const input = document.querySelector('input[type="file"]')!;
    expect(input.getAttribute('aria-describedby')?.split(' ')).toEqual([
      'cv-hint',
      name.id,
    ]);
  });

  it('les libellés existent dans les 5 langues', () => {
    for (const m of [fr, en, es, pt, ar]) {
      expect(m.cercle.cvChoose).toBeTruthy();
      expect(m.cercle.cvEmpty).toBeTruthy();
      expect(m.contentAdmin.md_fileChoose).toBeTruthy();
      expect(m.contentAdmin.md_fileEmpty).toBeTruthy();
    }
  });

  it('le formulaire du Cercle et la médiathèque utilisent le sélecteur stylé', () => {
    for (const f of [
      ['components', 'cercle', 'cercle-request-form.tsx'],
      ['app', '[locale]', '(app)', 'admin', 'contenus', 'medias', 'page.tsx'],
    ]) {
      const src = readFileSync(join(process.cwd(), 'src', ...f), 'utf8');
      expect(src, f.join('/')).toContain('<FilePicker');
      expect(src, f.join('/')).not.toContain('type="file"');
    }
  });
});

describe('nom accessible du sélecteur de fichier', () => {
  it('le libellé du champ nomme seul le fichier ; le bouton ne s’y ajoute pas', () => {
    render(
      <>
        <label htmlFor="cv">CV court</label>
        <FilePicker
          id="cv"
          chooseLabel="Choisir un fichier"
          emptyLabel="Aucun fichier choisi"
          fileName={null}
        />
      </>,
    );
    const input = screen.getByLabelText('CV court');
    const wrapping = input.closest('label');
    const visible = wrapping?.querySelector('[aria-hidden="true"]:not(svg)');
    expect(visible?.textContent).toBe('Choisir un fichier');
    // The chosen file's name is announced when it changes.
    const status = document.getElementById(`${input.id}-file`);
    expect(status?.getAttribute('aria-live')).toBe('polite');
  });
});
