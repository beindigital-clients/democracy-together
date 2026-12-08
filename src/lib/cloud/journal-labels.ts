import type { Doc } from '@convex/_generated/dataModel';

// FRENCH LABELS OF THE CLOUD SPACE'S BACK OFFICE (GLOSSARY.md).
//
// The cloud space is French-only for now (client decision), so these labels
// are written here and not in `messages/*.json`. They are PURE data and
// functions, so a unit test can hold them against the backend's validators:
// an action added to `cloudJournalAction` (convex/lib/tables/cloud.ts) without
// its label here fails `journal-labels.test.ts`, instead of showing a raw
// technical code to the administrator.

export type CloudJournalAction = Doc<'cloudJournal'>['action'];
export type CloudRole = Doc<'cloudGuests'>['role'];

// `Record<…>` makes the compiler refuse a missing entry as well. The test
// repeats the check against the validator itself, at runtime.
export const CLOUD_JOURNAL_ACTION_LABELS: Record<CloudJournalAction, string> = {
  code_requested: 'Code demandé',
  sign_in: 'Connexion',
  sign_in_failed: 'Connexion refusée',
  sign_out: 'Déconnexion',
  guest_added: 'Invité ajouté',
  guest_role_changed: 'Rôle modifié',
  guest_removed: 'Invité retiré',
  folder_created: 'Dossier créé',
  folder_renamed: 'Dossier renommé',
  folder_moved: 'Dossier déplacé',
  folder_deleted: 'Dossier supprimé',
  folder_restored: 'Dossier restauré',
  file_uploaded: 'Document déposé',
  file_version_uploaded: 'Nouvelle version déposée',
  file_opened: 'Document ouvert',
  file_downloaded: 'Document téléchargé',
  file_renamed: 'Document renommé',
  file_moved: 'Document déplacé',
  file_deleted: 'Document supprimé',
  file_restored: 'Document restauré',
};

// Ordered from the least to the most rights, as the glossary lists them.
export const CLOUD_ROLES = ['reader', 'contributor', 'manager'] as const;

export const CLOUD_ROLE_LABELS: Record<CloudRole, string> = {
  reader: 'Lecteur',
  contributor: 'Contributeur',
  manager: 'Gestionnaire',
};

/** Label of a journal action; the raw code for one this build does not know. */
export function cloudJournalActionLabel(action: string): string {
  return (
    (CLOUD_JOURNAL_ACTION_LABELS as Record<string, string | undefined>)[
      action
    ] ?? action
  );
}

/** Label of a guest role; the raw value for one this build does not know. */
export function cloudRoleLabel(role: string): string {
  return (
    (CLOUD_ROLE_LABELS as Record<string, string | undefined>)[role] ?? role
  );
}

// The journal stores a role as its code (`reader`) in the detail of a guest
// line, and a change as `reader → manager`. Both are shown with the French
// role names; any other detail (a version number, a folder path) is shown as
// written.
const ROLE_CODE = /\b(reader|contributor|manager)\b/g;

export function cloudJournalDetail(
  action: string,
  detail: string | undefined,
): string {
  if (!detail) return '';
  if (action === 'guest_added' || action === 'guest_role_changed') {
    return detail.replace(ROLE_CODE, (code) => cloudRoleLabel(code));
  }
  return detail;
}

export type JournalActor = {
  actorEmail?: string;
  actorUserId?: string;
};

// Who did it. A guest is named by address; a site administrator has no cloud
// address, so the line says "administrateur"; a code request or a failed
// sign-in has no actor yet beyond the address typed, kept in `actorEmail`.
export function cloudJournalActor(row: JournalActor): string {
  if (row.actorEmail) return row.actorEmail;
  if (row.actorUserId) return 'administrateur';
  return '—';
}
