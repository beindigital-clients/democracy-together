'use client';

import { useState, type FormEvent } from 'react';
import { useMutation, useQuery } from 'convex/react';
import { ChevronRight, Folder } from 'lucide-react';
import { api } from '@convex/_generated/api';
import type { Id } from '@convex/_generated/dataModel';
import { CLOUD_LIMITS } from '@convex/lib/cloud';
import { Button } from '@/components/ui/button';
import { FormError, TextField } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/skeleton';
import { useCloud, useCloudRun } from './cloud-context';
import { CloudBoundary } from './cloud-boundary';
import { CloudModal, ConfirmModal } from './cloud-modal';

// The dialogs of the actions on a folder or a document: create, rename, move,
// delete. ONE host renders them for the whole browser, so the document panel
// and the list rows ask for an action in the same way: by setting an
// `EntryAction`.

export type EntryAction =
  | { type: 'create-folder'; parentId?: Id<'cloudFolders'> }
  | { type: 'rename-folder'; id: Id<'cloudFolders'>; name: string }
  | { type: 'move-folder'; id: Id<'cloudFolders'>; name: string }
  | { type: 'delete-folder'; id: Id<'cloudFolders'>; name: string }
  | { type: 'rename-file'; id: Id<'cloudFiles'>; name: string }
  | { type: 'move-file'; id: Id<'cloudFiles'>; name: string }
  | { type: 'delete-file'; id: Id<'cloudFiles'>; name: string };

export function EntryDialogs({
  action,
  onClose,
  onDone,
}: {
  action: EntryAction | null;
  onClose: () => void;
  /** The action went through: the caller closes what depends on it. */
  onDone: (action: EntryAction) => void;
}) {
  const shown = action;
  const open = action !== null;

  return (
    <>
      <NameDialog
        open={open && (shown?.type === 'create-folder' || isRename(shown))}
        action={shown}
        onClose={onClose}
        onDone={onDone}
      />
      <MoveDialog
        open={open && isMove(shown)}
        action={shown}
        onClose={onClose}
        onDone={onDone}
      />
      <DeleteDialog
        open={open && isDelete(shown)}
        action={shown}
        onClose={onClose}
        onDone={onDone}
      />
    </>
  );
}

function isRename(
  a: EntryAction | null,
): a is Extract<EntryAction, { type: 'rename-folder' | 'rename-file' }> {
  return a?.type === 'rename-folder' || a?.type === 'rename-file';
}
function isMove(
  a: EntryAction | null,
): a is Extract<EntryAction, { type: 'move-folder' | 'move-file' }> {
  return a?.type === 'move-folder' || a?.type === 'move-file';
}
function isDelete(
  a: EntryAction | null,
): a is Extract<EntryAction, { type: 'delete-folder' | 'delete-file' }> {
  return a?.type === 'delete-folder' || a?.type === 'delete-file';
}

// --- Create folder, rename ---------------------------------------------------

function NameDialog({
  open,
  action,
  onClose,
  onDone,
}: {
  open: boolean;
  action: EntryAction | null;
  onClose: () => void;
  onDone: (action: EntryAction) => void;
}) {
  const { token } = useCloud();
  const run = useCloudRun();
  const createFolder = useMutation(api.cloudFiles.createFolder);
  const renameFolder = useMutation(api.cloudFiles.renameFolder);
  const renameFile = useMutation(api.cloudFiles.renameFile);

  const creating = action?.type === 'create-folder';
  const initial = isRename(action) ? action.name : '';
  const title = creating
    ? 'Nouveau dossier'
    : action?.type === 'rename-file'
      ? 'Renommer le document'
      : 'Renommer le dossier';

  return (
    <CloudModal open={open} onClose={onClose} title={title}>
      {/* Remounted per action so the field starts from the right name. */}
      {open && action ? (
        <NameForm
          key={`${action.type}:${'id' in action ? action.id : 'new'}`}
          initial={initial}
          label={creating ? 'Nom du dossier' : 'Nouveau nom'}
          hint={
            action.type === 'rename-file'
              ? 'Gardez la même extension : elle indique le format du document.'
              : undefined
          }
          submitLabel={creating ? 'Créer le dossier' : 'Renommer'}
          onCancel={onClose}
          onSubmit={async (name) => {
            const result = await run(async () => {
              if (action.type === 'create-folder') {
                await createFolder({
                  token,
                  name,
                  ...(action.parentId ? { parentId: action.parentId } : {}),
                });
              } else if (action.type === 'rename-folder') {
                await renameFolder({ token, folderId: action.id, name });
              } else if (action.type === 'rename-file') {
                await renameFile({ token, fileId: action.id, name });
              }
            });
            if (result.ok) {
              onDone(action);
              return null;
            }
            return result.message;
          }}
        />
      ) : null}
    </CloudModal>
  );
}

function NameForm({
  initial,
  label,
  hint,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial: string;
  label: string;
  hint?: string;
  submitLabel: string;
  /** Resolves to an error sentence, or null when it worked. */
  onSubmit: (name: string) => Promise<string | null>;
  onCancel: () => void;
}) {
  const [name, setName] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Saisissez un nom.');
      return;
    }
    setError(null);
    setPending(true);
    const message = await onSubmit(trimmed);
    if (message) {
      setError(message);
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <TextField
        label={label}
        hint={hint}
        value={name}
        maxLength={CLOUD_LIMITS.nameMaxLength}
        autoComplete="off"
        data-autofocus=""
        onFocus={(event) => event.currentTarget.select()}
        onChange={(event) => {
          setName(event.target.value);
          setError(null);
        }}
        error={error}
      />
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          onClick={onCancel}
          disabled={pending}
        >
          Annuler
        </Button>
        <Button type="submit" disabled={pending}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}

// --- Move ----------------------------------------------------------------------

function MoveDialog({
  open,
  action,
  onClose,
  onDone,
}: {
  open: boolean;
  action: EntryAction | null;
  onClose: () => void;
  onDone: (action: EntryAction) => void;
}) {
  const move = isMove(action) ? action : null;
  return (
    <CloudModal
      open={open}
      onClose={onClose}
      title={
        move?.type === 'move-file'
          ? 'Déplacer le document'
          : 'Déplacer le dossier'
      }
    >
      {open && move ? (
        <MovePicker
          key={`${move.type}:${move.id}`}
          action={move}
          onCancel={onClose}
          onDone={onDone}
        />
      ) : null}
    </CloudModal>
  );
}

// A folder picker: browse down the tree, then "Déplacer ici". It reads the
// same `listFolder` as the main view, one level at a time.
function MovePicker({
  action,
  onCancel,
  onDone,
}: {
  action: Extract<EntryAction, { type: 'move-folder' | 'move-file' }>;
  onCancel: () => void;
  onDone: (action: EntryAction) => void;
}) {
  const { token, end } = useCloud();
  const run = useCloudRun();
  const moveFolder = useMutation(api.cloudFiles.moveFolder);
  const moveFile = useMutation(api.cloudFiles.moveFile);
  const [target, setTarget] = useState<Id<'cloudFolders'> | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit() {
    setError(null);
    setPending(true);
    const result = await run(async () => {
      if (action.type === 'move-folder') {
        await moveFolder({
          token,
          folderId: action.id,
          ...(target ? { parentId: target } : {}),
        });
      } else {
        await moveFile({
          token,
          fileId: action.id,
          ...(target ? { folderId: target } : {}),
        });
      }
    });
    if (result.ok) {
      onDone(action);
      return;
    }
    setError(result.message);
    setPending(false);
  }

  return (
    <div>
      <p className="text-sm text-ink-soft">
        Choisissez le dossier de destination pour «&nbsp;{action.name}&nbsp;».
      </p>
      <div className="mt-3">
        <CloudBoundary
          onUnauthenticated={() => end(true)}
          resetLabel="Revenir à la racine"
          onReset={() => setTarget(undefined)}
        >
          <MoveLevel
            target={target}
            onOpen={setTarget}
            hide={action.type === 'move-folder' ? action.id : undefined}
          />
        </CloudBoundary>
      </div>
      <FormError className="mt-3">{error}</FormError>
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          onClick={onCancel}
          disabled={pending}
        >
          Annuler
        </Button>
        <Button type="button" onClick={submit} disabled={pending}>
          Déplacer ici
        </Button>
      </div>
    </div>
  );
}

function MoveLevel({
  target,
  onOpen,
  hide,
}: {
  target: Id<'cloudFolders'> | undefined;
  onOpen: (id: Id<'cloudFolders'> | undefined) => void;
  /** The folder being moved: it cannot be a destination, nor hold itself. */
  hide?: Id<'cloudFolders'>;
}) {
  const { token } = useCloud();
  const data = useQuery(api.cloudFiles.listFolder, {
    token,
    ...(target ? { folderId: target } : {}),
  });

  if (!data) {
    return (
      <div aria-busy="true" className="space-y-2">
        <Skeleton className="h-9" />
        <Skeleton className="h-9" />
      </div>
    );
  }

  // Moving a folder into itself is refused by the server; here it simply is
  // not offered, and neither is anything below it.
  const inside = hide !== undefined && data.path.some((f) => f._id === hide);
  const folders = data.folders.filter((f) => f._id !== hide);

  return (
    <div>
      <p className="text-xs text-muted">
        Destination :{' '}
        <span className="text-ink">
          {data.path.length === 0
            ? 'Racine'
            : data.path.map((f) => f.name).join(' / ')}
        </span>
      </p>
      {data.path.length > 0 ? (
        <Button
          type="button"
          variant="link"
          size="inline"
          className="mt-2"
          onClick={() => {
            const parent = data.path[data.path.length - 2];
            onOpen(parent?._id);
          }}
        >
          Dossier parent
        </Button>
      ) : null}
      {inside ? (
        <p className="mt-2 text-sm text-bar-5">
          Un dossier ne peut pas être déplacé dans lui-même.
        </p>
      ) : (
        <ul className="mt-2 max-h-64 space-y-1 overflow-y-auto">
          {folders.map((folder) => (
            <li key={folder._id}>
              <button
                type="button"
                onClick={() => onOpen(folder._id)}
                className="flex w-full items-center gap-2 rounded-sm px-2 py-2 text-start text-sm hover:bg-surface-2"
              >
                <Folder
                  aria-hidden="true"
                  className="size-4 shrink-0 text-accent-text"
                />
                <span className="min-w-0 flex-1 truncate">{folder.name}</span>
                <ChevronRight
                  aria-hidden="true"
                  className="size-4 shrink-0 text-muted"
                />
              </button>
            </li>
          ))}
          {folders.length === 0 ? (
            <li className="px-2 py-2 text-sm text-muted">
              Aucun sous-dossier ici.
            </li>
          ) : null}
        </ul>
      )}
    </div>
  );
}

// --- Delete ------------------------------------------------------------------

function DeleteDialog({
  open,
  action,
  onClose,
  onDone,
}: {
  open: boolean;
  action: EntryAction | null;
  onClose: () => void;
  onDone: (action: EntryAction) => void;
}) {
  const { token } = useCloud();
  const run = useCloudRun();
  const deleteFolder = useMutation(api.cloudFiles.deleteFolder);
  const deleteFile = useMutation(api.cloudFiles.deleteFile);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const del = isDelete(action) ? action : null;
  const isFolder = del?.type === 'delete-folder';

  async function confirm() {
    if (!del) return;
    setError(null);
    setPending(true);
    const result = await run(async () => {
      if (del.type === 'delete-folder') {
        await deleteFolder({ token, folderId: del.id });
      } else {
        await deleteFile({ token, fileId: del.id });
      }
    });
    setPending(false);
    if (result.ok) onDone(del);
    else setError(result.message);
  }

  return (
    <ConfirmModal
      open={open}
      title={
        isFolder
          ? `Mettre le dossier «\u00a0${del?.name ?? ''}\u00a0» à la corbeille ?`
          : `Mettre le document «\u00a0${del?.name ?? ''}\u00a0» à la corbeille ?`
      }
      description={
        isFolder
          ? 'Le dossier et tout ce qu’il contient sont placés dans la corbeille. Les gestionnaires peuvent les restaurer.'
          : 'Le document est placé dans la corbeille. Les gestionnaires peuvent le restaurer.'
      }
      confirmLabel="Mettre à la corbeille"
      destructive
      pending={pending}
      error={error}
      onConfirm={confirm}
      onCancel={() => {
        setError(null);
        onClose();
      }}
    />
  );
}
