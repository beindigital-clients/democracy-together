// The documents attached to the invitation to the Cercle: vocabulary shared by
// the storage (convex/cercleDocuments.ts) and the sending (convex/cercleMailing.ts).

// In the order the message announces them: the brochure and the presentation
// note, then annex 1 (examples of Cercle messages) and annex 2 (an example of a
// KOHOP contribution).
export const DOCUMENT_KINDS = ['brochure', 'note', 'annex1', 'annex2'] as const;
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];

// The letter, and so its documents, exist in these two languages.
export type LetterLocale = 'fr' | 'en';

// The mail provider accepts 40 MB for a whole message, after Base64 encoding
// (x 4/3): four documents of at most 8 MB stay well under it.
export const DOCUMENT_MAX_BYTES = 8 * 1024 * 1024;
