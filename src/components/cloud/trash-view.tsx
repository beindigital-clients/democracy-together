'use client';

import { useState } from 'react';
import { useMutation, useQuery } from 'convex/react';
import { FileText, Folder, Undo2 } from 'lucide-react';
import { api } from '@convex/_generated/api';
import type { Id } from '@convex/_generated/dataModel';
import { Button } from '@/components/ui/button';
import { FormError } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDateTime } from '@/lib/cloud/labels';
import { CloudBoundary } from './cloud-boundary';
import { useCloud, useCloudRun } from './cloud-context';

// The trash, for managers only (the server refuses anyone else). A deleted
// folder hides everything it holds without touching it, so restoring the
// folder brings its content back as it was; a document inside a deleted folder
// can only be restored once the folder is.
export function TrashView({ onBack }: { onBack: () => void }) {
  const { end } = useCloud();
  return (
    <CloudBoundary
      onUnauthenticated={() => end(true)}
      resetLabel="Revenir aux documents"
      onReset={onBack}
    >
      <TrashContents />
    </CloudBoundary>
  );
}

function TrashContents() {
  const { token } = useCloud();
  const run = useCloudRun();
  const trash = useQuery(api.cloudFiles.listTrash, { token });
  const restoreFolder = useMutation(api.cloudFiles.restoreFolder);
  const restoreFile = useMutation(api.cloudFiles.restoreFile);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  async function restore(kind: 'folder' | 'file', id: string, name: string) {
    setError(null);
    setNotice('');
    setBusy(id);
    const result = await run(() =>
      kind === 'folder'
        ? restoreFolder({ token, folderId: id as Id<'cloudFolders'> })
        : restoreFile({ token, fileId: id as Id<'cloudFiles'> }),
    );
    setBusy(null);
    if (result.ok) setNotice(`«\u00a0${name}\u00a0» a été restauré.`);
    else setError(result.message);
  }

  if (!trash) {
    return (
      <div aria-busy="true" className="space-y-px">
        <Skeleton className="h-14" />
        <Skeleton className="h-14" />
      </div>
    );
  }

  const empty = trash.folders.length === 0 && trash.files.length === 0;

  return (
    <div>
      <h2 className="font-display text-2xl">Corbeille</h2>
      <p className="mt-2 max-w-[62ch] text-sm text-ink-soft">
        Ce qui a été supprimé reste ici, caché des autres invités. Restaurer un
        dossier rend aussi ce qu’il contient.
      </p>
      <p role="status" className="mt-3 min-h-5 text-sm text-ink-soft">
        {notice}
      </p>
      <FormError>{error}</FormError>

      <div className="mt-4">
        {empty ? (
          <p className="rounded-md border border-line bg-surface p-5 text-sm text-ink-soft">
            La corbeille est vide.
          </p>
        ) : (
          <ul className="divide-y divide-line rounded-md border border-line bg-surface">
            {trash.folders.map((folder) => (
              <TrashRow
                key={folder._id}
                kind="folder"
                name={folder.name}
                deletedAt={folder.deletedAt}
                deletedBy={folder.deletedBy}
                busy={busy === folder._id}
                onRestore={() => restore('folder', folder._id, folder.name)}
              />
            ))}
            {trash.files.map((file) => (
              <TrashRow
                key={file._id}
                kind="file"
                name={file.name}
                deletedAt={file.deletedAt}
                deletedBy={file.deletedBy}
                busy={busy === file._id}
                onRestore={() => restore('file', file._id, file.name)}
              />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function TrashRow({
  kind,
  name,
  deletedAt,
  deletedBy,
  busy,
  onRestore,
}: {
  kind: 'folder' | 'file';
  name: string;
  deletedAt: number;
  deletedBy: string;
  busy: boolean;
  onRestore: () => void;
}) {
  const Icon = kind === 'folder' ? Folder : FileText;
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-3">
      <Icon aria-hidden="true" className="size-5 shrink-0 text-muted" />
      <span className="min-w-0 flex-1">
        <span className="block break-words font-medium">{name}</span>
        <span className="mt-0.5 block text-xs text-muted [overflow-wrap:anywhere]">
          {kind === 'folder' ? 'Dossier' : 'Document'} · supprimé le{' '}
          {formatDateTime(deletedAt)}
          {deletedBy ? ` par ${deletedBy}` : ''}
        </span>
      </span>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={onRestore}
        disabled={busy}
      >
        <Undo2 aria-hidden="true" />
        Restaurer
        <span className="sr-only"> {name}</span>
      </Button>
    </li>
  );
}
