// The documents attached to the invitation to the Cercle: vocabulary shared by
// the storage (convex/cercleDocuments.ts) and the sending (convex/cercleMailing.ts).

// ONE document goes with the invitation: the "Plaquette Cercle des amis" (the
// reinforced brochure). The presentation note and the two annexes were attached
// before 01/12/2026; rows of those kinds may still exist in the table, they
// are never read nor sent.
export const DOCUMENT_KINDS = ['brochure'] as const;
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];

// The letter, and so its document, exist in these two languages.
export type LetterLocale = 'fr' | 'en';

// The name the recipient sees on the attachment, whatever the uploaded file
// was called.
export const ATTACHMENT_FILENAME: Record<LetterLocale, string> = {
  fr: 'Plaquette Cercle des amis.pdf',
  en: 'Circle of Friends brochure.pdf',
};

// The mail provider accepts 40 MB for a whole message, after Base64 encoding
// (x 4/3): one document of at most 8 MB stays well under it.
export const DOCUMENT_MAX_BYTES = 8 * 1024 * 1024;
