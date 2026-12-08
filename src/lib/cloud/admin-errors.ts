import { ConvexError } from 'convex/values';

// FRENCH MESSAGES FOR THE REFUSALS OF `convex/cloudAdmin.ts`.
//
// The backend throws `ConvexError('<CODE>')`: the code travels as the error's
// `data`. The administrator reads a sentence, never the code.

const MESSAGES: Record<string, string> = {
  INVALID_EMAIL: 'Cette adresse e-mail n’est pas valide.',
  ALREADY_GUEST: 'Cette adresse est déjà sur la liste des invités.',
  NOT_FOUND: 'Cet invité n’est plus sur la liste. Actualisez la page.',
};

const GENERIC =
  'L’action n’a pas abouti. Vérifiez vos droits d’administrateur, puis réessayez.';

/** The refusal code carried by a server error, or `null` if unknown. */
export function cloudAdminErrorCode(err: unknown): string | null {
  if (err instanceof ConvexError && typeof err.data === 'string') {
    return err.data;
  }
  // A production deployment may hand the code over as text in the message
  // ("Uncaught ConvexError: ALREADY_GUEST …").
  const message =
    err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  for (const code of Object.keys(MESSAGES)) {
    if (new RegExp(`(^|[^A-Z_])${code}([^A-Z_]|$)`).test(message)) return code;
  }
  return null;
}

export function cloudAdminErrorMessage(err: unknown): string {
  const code = cloudAdminErrorCode(err);
  return (code && MESSAGES[code]) || GENERIC;
}
