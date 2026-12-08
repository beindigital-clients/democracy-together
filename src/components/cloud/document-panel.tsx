'use client';

import { useRef } from 'react';
import { useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import {
  Download,
  ExternalLink,
  FolderInput,
  Pencil,
  Trash2,
  Upload,
} from 'lucide-react';
import { api } from '@convex/_generated/api';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { FormError } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/skeleton';
import {
  canContribute,
  formatDateTime,
  isManager,
  journalLabel,
  typeLabel,
} from '@/lib/cloud/labels';
import { ACCEPT_ATTRIBUTE, formatSize } from '@/lib/cloud/upload-check';
import { CloudBoundary } from './cloud-boundary';
import { useCloud } from './cloud-context';
import { CloudModal } from './cloud-modal';
import type { EntryAction } from './entry-dialogs';
import { UploadList } from './upload-zone';
import { useDownload } from './use-download';
import { isActive } from './use-uploads';
import { useUploads } from './uploads-context';

export type FileRow = FunctionReturnType<
  typeof api.cloudFiles.listFolder
>['files'][number];

// The side panel of one document: what it is, what can be done with it, its
// versions and its history. The history is readable by every guest who can
// see the document (GLOSSARY.md: document history).
export function DocumentPanel({
  file,
  onClose,
  onAction,
}: {
  file: FileRow | null;
  onClose: () => void;
  onAction: (action: EntryAction) => void;
}) {
  const { items } = useUploads();
  // The panel cannot be closed while a version sent from it is on its way:
  // closing would hide its progress and its outcome.
  const sending = file
    ? items.some((i) => i.fileId === file._id && isActive(i))
    : false;
  return (
    <CloudModal
      open={file !== null}
      onClose={onClose}
      title={file?.name ?? 'Document'}
      variant="drawer"
      closeDisabled={sending}
    >
      {file ? (
        <PanelBody
          key={file._id}
          file={file}
          onClose={onClose}
          onAction={onAction}
        />
      ) : null}
    </CloudModal>
  );
}

function PanelBody({
  file,
  onClose,
  onAction,
}: {
  file: FileRow;
  onClose: () => void;
  onAction: (action: EntryAction) => void;
}) {
  const { role, end } = useCloud();
  const download = useDownload();
  const uploads = useUploads();
  const picker = useRef<HTMLInputElement>(null);

  return (
    <div className="space-y-6">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline" size="label">
            {typeLabel(file.contentType)}
          </Badge>
          <span className="text-sm text-ink-soft">
            {formatSize(file.size)} · version {file.currentVersion}
          </span>
        </div>
        <p className="mt-2 text-sm text-ink-soft [overflow-wrap:anywhere]">
          Modifié le {formatDateTime(file.updatedAt)}
          {file.uploadedBy ? ` · ajouté par ${file.uploadedBy}` : ''}
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          onClick={() => void download.start(file._id, 'open')}
        >
          <ExternalLink aria-hidden="true" />
          Ouvrir
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => void download.start(file._id, 'download')}
        >
          <Download aria-hidden="true" />
          Télécharger
        </Button>
        {canContribute(role) ? (
          <Button
            type="button"
            variant="outline"
            onClick={() => picker.current?.click()}
          >
            <Upload aria-hidden="true" />
            Nouvelle version
          </Button>
        ) : null}
        {isManager(role) ? (
          <>
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                onAction({ type: 'rename-file', id: file._id, name: file.name })
              }
            >
              <Pencil aria-hidden="true" />
              Renommer
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                onAction({ type: 'move-file', id: file._id, name: file.name })
              }
            >
              <FolderInput aria-hidden="true" />
              Déplacer
            </Button>
          </>
        ) : null}
        {file.canDelete ? (
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              onAction({ type: 'delete-file', id: file._id, name: file.name })
            }
          >
            <Trash2 aria-hidden="true" />
            Mettre à la corbeille
          </Button>
        ) : null}
      </div>
      <input
        ref={picker}
        type="file"
        hidden
        tabIndex={-1}
        accept={ACCEPT_ATTRIBUTE}
        onChange={(event) => {
          uploads.add(Array.from(event.target.files ?? []), {
            kind: 'version',
            fileId: file._id,
            documentName: file.name,
          });
          event.target.value = '';
        }}
      />
      <FormError>{download.error}</FormError>
      {uploads.items.some((i) => i.fileId === file._id && isActive(i)) ? (
        <p className="text-xs text-muted">
          Ce panneau ne peut pas être fermé pendant l’envoi.
        </p>
      ) : null}
      <UploadList
        items={uploads.items.filter((i) => i.fileId === file._id)}
        onClear={uploads.clearFinished}
        onCancel={uploads.cancel}
      />

      <CloudBoundary
        onUnauthenticated={() => end(true)}
        resetLabel="Fermer"
        onReset={onClose}
      >
        <History file={file} onDownload={download.start} />
      </CloudBoundary>
    </div>
  );
}

function History({
  file,
  onDownload,
}: {
  file: FileRow;
  onDownload: ReturnType<typeof useDownload>['start'];
}) {
  const { token } = useCloud();
  const history = useQuery(api.cloudFiles.fileHistory, {
    token,
    fileId: file._id,
  });

  if (!history) {
    return (
      <div aria-busy="true" className="space-y-2">
        <Skeleton className="h-5 w-32" />
        <Skeleton className="h-12" />
        <Skeleton className="h-12" />
      </div>
    );
  }

  return (
    <>
      <section aria-labelledby="doc-versions">
        <h3 id="doc-versions" className="font-display text-lg">
          Versions
        </h3>
        <ul className="mt-2 divide-y divide-line rounded-sm border border-line">
          {history.versions.map((version) => (
            <li
              key={version.version}
              className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-2 text-sm"
            >
              <div className="min-w-0">
                <p className="font-medium">
                  Version {version.version}
                  {version.version === history.file.currentVersion
                    ? ' (actuelle)'
                    : ''}
                </p>
                <p className="text-xs text-muted [overflow-wrap:anywhere]">
                  {formatDateTime(version.createdAt)} ·{' '}
                  {formatSize(version.size)}
                  {version.uploadedBy ? ` · ${version.uploadedBy}` : ''}
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() =>
                  void onDownload(file._id, 'download', {
                    version: version.version,
                  })
                }
              >
                <Download aria-hidden="true" />
                Télécharger
                <span className="sr-only"> la version {version.version}</span>
              </Button>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="doc-journal">
        <h3 id="doc-journal" className="font-display text-lg">
          Historique
        </h3>
        {history.lines.length === 0 ? (
          <p className="mt-2 text-sm text-muted">
            Rien à signaler pour le moment.
          </p>
        ) : (
          <ol className="mt-2 space-y-2">
            {history.lines.map((line, index) => (
              <li
                key={`${line.at}-${index}`}
                className="text-sm [overflow-wrap:anywhere]"
              >
                <span className="text-ink">
                  {line.actorEmail ?? 'Un administrateur'}
                </span>{' '}
                <span className="text-ink-soft">
                  {journalLabel(line.action, line.version)}
                </span>
                <span className="block text-xs text-muted">
                  {formatDateTime(line.at)}
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </>
  );
}
