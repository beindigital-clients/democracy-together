// CLOUD SPACE — reading the backend's refusals on the screen side.
//
// Every refusal of convex/cloud*.ts is a `ConvexError` whose `data` is a plain
// string code. This module is the only place that turns a code into a French
// sentence (the cloud space is French-only for now: no messages/*.json entry).
// A code nobody planned for gets the generic sentence, never the raw code.

/** The string code of a `ConvexError`, or null for any other failure. */
export function cloudErrorCode(error: unknown): string | null {
  if (typeof error !== 'object' || error === null) return null;
  const data = (error as { data?: unknown }).data;
  return typeof data === 'string' ? data : null;
}

/** The session is gone (ended, revoked, guest removed): sign in again. */
export function isUnauthenticated(error: unknown): boolean {
  return cloudErrorCode(error) === 'UNAUTHENTICATED';
}

export const GENERIC_ERROR =
  'Une erreur est survenue. Réessayez dans un instant.';

const MESSAGES: Record<string, string> = {
  // Doors.
  INVALID_EMAIL: "Cette adresse e-mail n'est pas valide.",
  INVALID_CODE:
    "Ce code n'est pas valide ou n'est plus valable. Vérifiez-le, ou demandez-en un nouveau.",
  RATE_LIMITED:
    'Trop de tentatives. Patientez quelques minutes, puis réessayez.',
  // Session and rights.
  UNAUTHENTICATED: 'Votre session a pris fin. Connectez-vous de nouveau.',
  FORBIDDEN: "Vous n'avez pas le droit d'effectuer cette action.",
  // Folders and documents.
  NOT_FOUND: "Cet élément n'existe plus.",
  NAME_TAKEN: 'Ce nom est déjà utilisé dans ce dossier.',
  INVALID_NAME:
    "Ce nom n'est pas valide. Pour un document, gardez la même extension.",
  TOO_DEEP: 'Les dossiers ne peuvent pas être imbriqués à plus de 8 niveaux.',
  TOO_BIG: 'Ce dossier contient trop d’éléments pour être traité en une fois.',
  INVALID_MOVE: 'Un dossier ne peut pas être déplacé dans lui-même.',
  INVALID_RESTORE:
    "Impossible de restaurer ici : le dossier d'origine est dans la corbeille. Restaurez-le d'abord.",
  // Uploads.
  FILE_TOO_LARGE: 'Ce fichier dépasse la taille maximale de 50 Mo.',
  FILE_EMPTY: 'Ce fichier est vide.',
  FILE_TYPE_NOT_ALLOWED: "Ce type de fichier n'est pas accepté.",
  FILE_CONTENT_MISMATCH:
    "Le contenu de ce fichier ne correspond pas à son extension. Il n'a pas été envoyé.",
  INVALID_FILE: "Ce fichier n'a pas pu être enregistré. Réessayez.",
  TOO_MANY_VERSIONS:
    'Ce document a atteint le nombre maximal de versions (100).',
  QUOTA: "L'espace de stockage est plein. Contactez l'équipe.",
};

/** The French sentence for a backend code (unknown codes: the generic one). */
export function messageForCode(code: string | null): string {
  return (code && MESSAGES[code]) || GENERIC_ERROR;
}

/** The French sentence for any thrown value. */
export function cloudErrorMessage(error: unknown): string {
  return messageForCode(cloudErrorCode(error));
}
