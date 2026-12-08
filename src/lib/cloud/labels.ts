// CLOUD SPACE — words shown to guests (French only for now).

export type CloudRole = 'reader' | 'contributor' | 'manager';

const ROLE_LABELS: Record<CloudRole, string> = {
  reader: 'Lecteur',
  contributor: 'Contributeur',
  manager: 'Gestionnaire',
};

export function roleLabel(role: CloudRole): string {
  return ROLE_LABELS[role];
}

/** Contributors and managers add folders and documents. */
export function canContribute(role: CloudRole): boolean {
  return role === 'contributor' || role === 'manager';
}

/** Managers rename, move, delete anything and see the trash. */
export function isManager(role: CloudRole): boolean {
  return role === 'manager';
}

// What each journal line says a guest did, to read after the name of whoever
// did it: "marie@… a ouvert le document". Only document actions reach a
// document's history (convex/cloudFiles.ts `fileHistory`).
const JOURNAL_LABELS: Record<string, string> = {
  file_uploaded: 'a ajouté le document',
  file_version_uploaded: 'a ajouté une nouvelle version',
  file_opened: 'a ouvert le document',
  file_downloaded: 'a téléchargé le document',
  file_renamed: 'a renommé le document',
  file_moved: 'a déplacé le document',
  file_deleted: 'a mis le document à la corbeille',
  file_restored: 'a restauré le document',
};

export function journalLabel(action: string, version?: number): string {
  const base = JOURNAL_LABELS[action] ?? 'a agi sur le document';
  const needsVersion =
    action === 'file_opened' ||
    action === 'file_downloaded' ||
    action === 'file_version_uploaded';
  return needsVersion && version !== undefined
    ? `${base} (version ${version})`
    : base;
}

// The format shown in a list, from the type the server recognised.
const TYPE_LABELS: [prefix: string, label: string][] = [
  ['application/pdf', 'PDF'],
  ['image/png', 'Image PNG'],
  ['image/jpeg', 'Image JPEG'],
  ['image/webp', 'Image WebP'],
  ['application/vnd.openxmlformats-officedocument.wordprocessingml', 'Word'],
  ['application/vnd.openxmlformats-officedocument.spreadsheetml', 'Excel'],
  [
    'application/vnd.openxmlformats-officedocument.presentationml',
    'PowerPoint',
  ],
  ['application/vnd.oasis.opendocument.text', 'Texte OpenDocument'],
  ['application/vnd.oasis.opendocument.spreadsheet', 'Tableur OpenDocument'],
  ['text/plain', 'Texte'],
  ['text/markdown', 'Markdown'],
  ['text/csv', 'CSV'],
];

export function typeLabel(contentType: string): string {
  const found = TYPE_LABELS.find(([prefix]) => contentType.startsWith(prefix));
  return found ? found[1] : 'Document';
}

/** A short absolute date and time, in French, for histories and lists. */
export function formatDateTime(ms: number): string {
  return new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(ms);
}

export function formatDate(ms: number): string {
  return new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(ms);
}
