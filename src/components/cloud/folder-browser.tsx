'use client';

import { useEffect, useRef, useState } from 'react';
import { useQuery } from 'convex/react';
import {
  ChevronRight,
  Download,
  ExternalLink,
  FileText,
  Folder,
  FolderInput,
  FolderPlus,
  Pencil,
  Trash2,
} from 'lucide-react';
import { api } from '@convex/_generated/api';
import type { Id } from '@convex/_generated/dataModel';
import { Button } from '@/components/ui/button';
import { FormError } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/skeleton';
import {
  canContribute,
  formatDate,
  isManager,
  typeLabel,
} from '@/lib/cloud/labels';
import { formatSize } from '@/lib/cloud/upload-check';
import { CloudBoundary } from './cloud-boundary';
import { useCloud } from './cloud-context';
import { DocumentPanel } from './document-panel';
import { EntryDialogs, type EntryAction } from './entry-dialogs';
import { EntryMenu, type MenuEntry } from './entry-menu';
import { UploadList, UploadZone } from './upload-zone';
import { useDownload } from './use-download';
import { useUploads } from './uploads-context';

type FolderId = Id<'cloudFolders'>;

const BREADCRUMB_LABEL = 'Chemin du dossier';

// The folder tree, one level at a time. The current folder lives in state
// here; the folder's content is read, and every action is made, one level
// down — behind a boundary, because a query refused for `NOT_FOUND` (the
// folder was deleted meanwhile) throws while rendering.
export function FolderBrowser() {
  const { end } = useCloud();
  const [folderId, setFolderId] = useState<FolderId | undefined>();

  return (
    <CloudBoundary
      onUnauthenticated={() => end(true)}
      resetLabel="Revenir à la racine"
      onReset={() => setFolderId(undefined)}
    >
      <FolderContents folderId={folderId} onOpenFolder={setFolderId} />
    </CloudBoundary>
  );
}

const DONE_NOTICES: Record<EntryAction['type'], string> = {
  'create-folder': 'Dossier créé.',
  'rename-folder': 'Dossier renommé.',
  'move-folder': 'Dossier déplacé.',
  'delete-folder': 'Dossier placé dans la corbeille.',
  'rename-file': 'Document renommé.',
  'move-file': 'Document déplacé.',
  'delete-file': 'Document placé dans la corbeille.',
};

function FolderContents({
  folderId,
  onOpenFolder,
}: {
  folderId: FolderId | undefined;
  onOpenFolder: (id: FolderId | undefined) => void;
}) {
  const { token, role } = useCloud();
  const data = useQuery(api.cloudFiles.listFolder, {
    token,
    ...(folderId ? { folderId } : {}),
  });
  const uploads = useUploads();
  const download = useDownload();
  const [selectedId, setSelectedId] = useState<Id<'cloudFiles'> | null>(null);
  const [action, setAction] = useState<EntryAction | null>(null);
  const [notice, setNotice] = useState('');

  // After opening a folder, focus goes to its title: the content changed, and
  // a keyboard user must not be left on a button that no longer exists.
  const heading = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    heading.current?.focus();
  }, [folderId]);

  const contribute = canContribute(role);
  const manager = isManager(role);
  const selected = data?.files.find((f) => f._id === selectedId) ?? null;
  const here = data?.path[data.path.length - 1];

  function onDone(done: EntryAction) {
    setAction(null);
    setNotice(DONE_NOTICES[done.type]);
    // A document that was deleted or moved is no longer in this list.
    if (
      (done.type === 'delete-file' || done.type === 'move-file') &&
      done.id === selectedId
    ) {
      setSelectedId(null);
    }
  }

  return (
    <div>
      <nav aria-label={BREADCRUMB_LABEL}>
        <ol className="flex flex-wrap items-center gap-x-1 gap-y-1 text-sm">
          <li className="flex items-center gap-1">
            {data && data.path.length === 0 ? (
              <span aria-current="page" className="font-medium text-ink">
                Espace cloud
              </span>
            ) : (
              <Button
                type="button"
                variant="link"
                size="inline"
                onClick={() => onOpenFolder(undefined)}
              >
                Espace cloud
              </Button>
            )}
          </li>
          {data?.path.map((step, index) => {
            const last = index === data.path.length - 1;
            return (
              <li key={step._id} className="flex items-center gap-1">
                <ChevronRight
                  aria-hidden="true"
                  className="size-4 shrink-0 text-muted"
                />
                {last ? (
                  <span
                    aria-current="page"
                    className="font-medium text-ink break-all"
                  >
                    {step.name}
                  </span>
                ) : (
                  <Button
                    type="button"
                    variant="link"
                    size="inline"
                    className="break-all"
                    onClick={() => onOpenFolder(step._id)}
                  >
                    {step.name}
                  </Button>
                )}
              </li>
            );
          })}
        </ol>
      </nav>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <h2
          ref={heading}
          tabIndex={-1}
          className="font-display text-2xl break-words"
        >
          {here ? here.name : 'Documents'}
        </h2>
        {contribute ? (
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              setAction({
                type: 'create-folder',
                ...(folderId ? { parentId: folderId } : {}),
              })
            }
          >
            <FolderPlus aria-hidden="true" />
            Nouveau dossier
          </Button>
        ) : null}
      </div>

      <p role="status" className="mt-2 min-h-5 text-sm text-ink-soft">
        {notice}
      </p>
      <FormError>{download.error}</FormError>

      {contribute ? (
        <div className="mt-4 space-y-3">
          <UploadZone
            onFiles={(files) =>
              uploads.add(files, {
                kind: 'folder',
                ...(folderId ? { folderId } : {}),
              })
            }
          />
          <UploadList
            items={uploads.items.filter((i) => i.fileId === undefined)}
            onClear={uploads.clearFinished}
            onCancel={uploads.cancel}
          />
        </div>
      ) : null}

      <div className="mt-6" aria-busy={data === undefined}>
        {data === undefined ? (
          <ListSkeleton />
        ) : data.folders.length === 0 && data.files.length === 0 ? (
          <p className="rounded-md border border-line bg-surface p-5 text-sm text-ink-soft">
            {folderId
              ? 'Ce dossier est vide.'
              : 'Aucun document pour le moment.'}
            {contribute ? ' Ajoutez des documents avec la zone ci-dessus.' : ''}
          </p>
        ) : (
          <ul className="divide-y divide-line rounded-md border border-line bg-surface">
            {data.folders.map((folder) => {
              const entries: MenuEntry[] = manager
                ? [
                    {
                      label: 'Renommer',
                      icon: <Pencil aria-hidden="true" />,
                      onSelect: () =>
                        setAction({
                          type: 'rename-folder',
                          id: folder._id,
                          name: folder.name,
                        }),
                    },
                    {
                      label: 'Déplacer',
                      icon: <FolderInput aria-hidden="true" />,
                      onSelect: () =>
                        setAction({
                          type: 'move-folder',
                          id: folder._id,
                          name: folder.name,
                        }),
                    },
                    {
                      label: 'Mettre à la corbeille',
                      icon: <Trash2 aria-hidden="true" />,
                      destructive: true,
                      onSelect: () =>
                        setAction({
                          type: 'delete-folder',
                          id: folder._id,
                          name: folder.name,
                        }),
                    },
                  ]
                : [];
              return (
                <li key={folder._id} className="flex items-center gap-1 pe-1">
                  <button
                    type="button"
                    onClick={() => onOpenFolder(folder._id)}
                    className="flex min-w-0 flex-1 items-center gap-3 px-3 py-3 text-start hover:bg-surface-2"
                  >
                    <Folder
                      aria-hidden="true"
                      className="size-5 shrink-0 text-accent-text"
                    />
                    <span className="min-w-0 flex-1 break-words font-medium">
                      {folder.name}
                    </span>
                    <ChevronRight
                      aria-hidden="true"
                      className="size-4 shrink-0 text-muted"
                    />
                  </button>
                  <EntryMenu name={folder.name} entries={entries} />
                </li>
              );
            })}
            {data.files.map((file) => {
              const entries: MenuEntry[] = [
                {
                  label: 'Ouvrir',
                  icon: <ExternalLink aria-hidden="true" />,
                  onSelect: () => void download.start(file._id, 'open'),
                },
                {
                  label: 'Télécharger',
                  icon: <Download aria-hidden="true" />,
                  onSelect: () => void download.start(file._id, 'download'),
                },
                ...(manager
                  ? [
                      {
                        label: 'Renommer',
                        icon: <Pencil aria-hidden="true" />,
                        onSelect: () =>
                          setAction({
                            type: 'rename-file',
                            id: file._id,
                            name: file.name,
                          }),
                      },
                      {
                        label: 'Déplacer',
                        icon: <FolderInput aria-hidden="true" />,
                        onSelect: () =>
                          setAction({
                            type: 'move-file',
                            id: file._id,
                            name: file.name,
                          }),
                      },
                    ]
                  : []),
                ...(file.canDelete
                  ? [
                      {
                        label: 'Mettre à la corbeille',
                        icon: <Trash2 aria-hidden="true" />,
                        destructive: true,
                        onSelect: () =>
                          setAction({
                            type: 'delete-file',
                            id: file._id,
                            name: file.name,
                          }),
                      },
                    ]
                  : []),
              ];
              return (
                <li key={file._id} className="flex items-center gap-1 pe-1">
                  <button
                    type="button"
                    onClick={() => setSelectedId(file._id)}
                    className="flex min-w-0 flex-1 items-center gap-3 px-3 py-3 text-start hover:bg-surface-2"
                  >
                    <FileText
                      aria-hidden="true"
                      className="size-5 shrink-0 text-muted"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block break-words font-medium">
                        {file.name}
                      </span>
                      <span className="mt-0.5 block text-xs text-muted [overflow-wrap:anywhere]">
                        {typeLabel(file.contentType)} · {formatSize(file.size)}
                        {file.currentVersion > 1
                          ? ` · version ${file.currentVersion}`
                          : ''}{' '}
                        · {formatDate(file.updatedAt)}
                        {file.uploadedBy ? ` · ${file.uploadedBy}` : ''}
                      </span>
                    </span>
                  </button>
                  <EntryMenu name={file.name} entries={entries} />
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <DocumentPanel
        file={selected}
        onClose={() => setSelectedId(null)}
        onAction={setAction}
      />
      <EntryDialogs
        action={action}
        onClose={() => setAction(null)}
        onDone={onDone}
      />
    </div>
  );
}

function ListSkeleton() {
  return (
    <div className="space-y-px overflow-hidden rounded-md border border-line">
      {[0, 1, 2, 3].map((i) => (
        <Skeleton key={i} className="h-14 rounded-none" />
      ))}
    </div>
  );
}
