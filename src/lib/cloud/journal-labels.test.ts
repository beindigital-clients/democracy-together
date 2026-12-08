import { describe, it, expect } from 'vitest';
import { ConvexError } from 'convex/values';
import { cloudJournalAction, cloudRole } from '@convex/lib/tables/cloud';
import {
  CLOUD_JOURNAL_ACTION_LABELS,
  CLOUD_ROLES,
  CLOUD_ROLE_LABELS,
  cloudJournalActionLabel,
  cloudJournalActor,
  cloudJournalDetail,
  cloudRoleLabel,
} from '@/lib/cloud/journal-labels';
import { cloudAdminErrorMessage } from '@/lib/cloud/admin-errors';

// The literals of a `v.union(v.literal(…), …)` validator.
function literals(validator: { members: { value: string }[] }): string[] {
  return validator.members.map((m) => m.value);
}

describe('journal du cloud : libellés français', () => {
  const actions = literals(cloudJournalAction);

  it('le validateur expose bien des actions (sinon ce test est vide)', () => {
    expect(actions.length).toBeGreaterThan(10);
  });

  it.each(actions)('l’action %s a un libellé français', (action) => {
    const label = CLOUD_JOURNAL_ACTION_LABELS[action as never];
    expect(label, `Libellé manquant pour « ${action} »`).toBeTruthy();
    // A label that is the raw code would be a label in name only.
    expect(label).not.toBe(action);
    expect(label).not.toMatch(/_/);
  });

  it('aucun libellé ne vise une action que le validateur ne connaît plus', () => {
    expect(Object.keys(CLOUD_JOURNAL_ACTION_LABELS).sort()).toEqual(
      [...actions].sort(),
    );
  });

  it('un code inconnu reste lisible tel quel, sans erreur', () => {
    expect(cloudJournalActionLabel('future_action')).toBe('future_action');
    expect(cloudJournalActionLabel('sign_in')).toBe('Connexion');
  });
});

describe('rôles d’invité : libellés français', () => {
  it('chaque rôle du validateur a son libellé, dans l’ordre des droits', () => {
    expect([...CLOUD_ROLES]).toEqual(literals(cloudRole));
    for (const role of literals(cloudRole)) {
      expect(CLOUD_ROLE_LABELS[role as never]).toBeTruthy();
    }
    expect(CLOUD_ROLES.map(cloudRoleLabel)).toEqual([
      'Lecteur',
      'Contributeur',
      'Gestionnaire',
    ]);
  });
});

describe('détail et auteur d’une ligne du journal', () => {
  it('traduit les rôles dans le détail d’un ajout et d’un changement de rôle', () => {
    expect(cloudJournalDetail('guest_added', 'contributor')).toBe(
      'Contributeur',
    );
    expect(cloudJournalDetail('guest_role_changed', 'reader → manager')).toBe(
      'Lecteur → Gestionnaire',
    );
  });

  it('laisse tel quel le détail des autres actions', () => {
    expect(cloudJournalDetail('file_version_uploaded', 'manager copy')).toBe(
      'manager copy',
    );
    expect(cloudJournalDetail('sign_in', undefined)).toBe('');
  });

  it('nomme l’auteur : adresse, administrateur, ou rien', () => {
    expect(cloudJournalActor({ actorEmail: 'a@b.org' })).toBe('a@b.org');
    expect(cloudJournalActor({ actorUserId: 'u1' })).toBe('administrateur');
    expect(
      cloudJournalActor({ actorEmail: 'a@b.org', actorUserId: 'u1' }),
    ).toBe('a@b.org');
    expect(cloudJournalActor({})).toBe('—');
  });
});

describe('refus du back-office cloud : messages français', () => {
  it('traduit les deux refus de la liste des invités', () => {
    expect(cloudAdminErrorMessage(new ConvexError('INVALID_EMAIL'))).toMatch(
      /adresse e-mail/,
    );
    expect(cloudAdminErrorMessage(new ConvexError('ALREADY_GUEST'))).toMatch(
      /déjà/,
    );
  });

  it('lit aussi le code dans le texte d’une erreur ordinaire', () => {
    expect(
      cloudAdminErrorMessage(
        new Error('[Request ID: x] Server Error ALREADY_GUEST'),
      ),
    ).toMatch(/déjà/);
  });

  it('retombe sur un message général, jamais sur un code brut', () => {
    const message = cloudAdminErrorMessage(new Error('boom'));
    expect(message).not.toMatch(/boom/);
    expect(message).toMatch(/droits/);
  });
});
