import { CLOUD_LIMITS, cleanCloudName } from '@convex/lib/cloud';
import { ACCEPTED_EXTENSIONS, extensionOf } from '@convex/lib/fileCheck';

// CLOUD SPACE — what the browser checks BEFORE sending a file.
//
// This saves a 50 MB round trip for a file the server would refuse anyway. It
// is a convenience, not a barrier: the server re-checks the size, the name
// and, above all, the first bytes of the file (convex/cloudFiles.ts).

export const MAX_FILE_BYTES = CLOUD_LIMITS.maxFileBytes;

/** The `accept` attribute of the file input, derived from the shared list. */
export const ACCEPT_ATTRIBUTE = ACCEPTED_EXTENSIONS.map((e) => `.${e}`).join(
  ',',
);

/** The accepted extensions as a readable list ("pdf, png, …"). */
export const ACCEPTED_LABEL = ACCEPTED_EXTENSIONS.join(', ');

export type UploadRefusal =
  'INVALID_NAME' | 'FILE_EMPTY' | 'FILE_TOO_LARGE' | 'FILE_TYPE_NOT_ALLOWED';

type FileLike = { name: string; size: number };

/** The code of the refusal, or null when the file may be sent. */
export function checkUploadFile(file: FileLike): UploadRefusal | null {
  const name = cleanCloudName(file.name);
  if (!name) return 'INVALID_NAME';
  if (file.size === 0) return 'FILE_EMPTY';
  if (file.size > MAX_FILE_BYTES) return 'FILE_TOO_LARGE';
  if (!ACCEPTED_EXTENSIONS.includes(extensionOf(name))) {
    return 'FILE_TYPE_NOT_ALLOWED';
  }
  return null;
}

/**
 * Same checks for a NEW VERSION of an existing document: the file must keep
 * the document's format (a ".pdf" stays a PDF), otherwise the format check
 * would compare the bytes with the wrong extension.
 */
export function checkVersionFile(
  file: FileLike,
  documentName: string,
): UploadRefusal | 'FILE_OTHER_FORMAT' | null {
  const refusal = checkUploadFile(file);
  if (refusal) return refusal;
  const same =
    formatOf(extensionOf(cleanCloudName(file.name))) ===
    formatOf(extensionOf(documentName));
  return same ? null : 'FILE_OTHER_FORMAT';
}

// ".jpg" and ".jpeg" are two spellings of one format (they share one entry in
// the server's list); every other extension is a format of its own.
function formatOf(extension: string): string {
  return extension === 'jpeg' ? 'jpg' : extension;
}

/** Name sent to the server for a new document. */
export function uploadName(file: { name: string }): string {
  return cleanCloudName(file.name);
}

/** Size as a French reader writes it: "512 o", "1,5 Ko", "48 Mo". */
export function formatSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '';
  if (bytes < 1024) return `${bytes}\u00a0o`;
  const units = ['Ko', 'Mo', 'Go'];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  const rounded = value >= 10 ? Math.round(value) : Math.round(value * 10) / 10;
  return `${String(rounded).replace('.', ',')}\u00a0${units[unit]}`;
}
