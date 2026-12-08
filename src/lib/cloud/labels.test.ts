import { describe, expect, it } from 'vitest';
import {
  canContribute,
  isManager,
  journalLabel,
  roleLabel,
  typeLabel,
} from './labels';

describe('roles', () => {
  it('names the three roles in French', () => {
    expect(roleLabel('reader')).toBe('Lecteur');
    expect(roleLabel('contributor')).toBe('Contributeur');
    expect(roleLabel('manager')).toBe('Gestionnaire');
  });

  it('lets contributors and managers add, readers not', () => {
    expect(canContribute('reader')).toBe(false);
    expect(canContribute('contributor')).toBe(true);
    expect(canContribute('manager')).toBe(true);
  });

  it('keeps manager powers to managers', () => {
    expect(isManager('reader')).toBe(false);
    expect(isManager('contributor')).toBe(false);
    expect(isManager('manager')).toBe(true);
  });
});

describe('journalLabel', () => {
  it('says what was done, in French', () => {
    expect(journalLabel('file_uploaded')).toBe('a ajouté le document');
    expect(journalLabel('file_deleted')).toBe(
      'a mis le document à la corbeille',
    );
  });

  it('names the version for the actions that concern one', () => {
    expect(journalLabel('file_downloaded', 3)).toBe(
      'a téléchargé le document (version 3)',
    );
    expect(journalLabel('file_renamed', 3)).toBe('a renommé le document');
  });

  it('has a neutral sentence for an action it does not know', () => {
    expect(journalLabel('something_new')).toBe('a agi sur le document');
  });
});

describe('typeLabel', () => {
  it('names the formats the server recognises', () => {
    expect(typeLabel('application/pdf')).toBe('PDF');
    expect(
      typeLabel(
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      ),
    ).toBe('Word');
    expect(typeLabel('text/csv; charset=utf-8')).toBe('CSV');
  });

  it('falls back to a plain word', () => {
    expect(typeLabel('application/x-unknown')).toBe('Document');
  });
});
