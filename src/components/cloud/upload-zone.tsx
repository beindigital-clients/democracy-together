'use client';

import { useId, useRef, useState, type DragEvent } from 'react';
import { CheckCircle2, TriangleAlert, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ProgressBar } from '@/components/ui/progress-bar';
import {
  ACCEPT_ATTRIBUTE,
  ACCEPTED_LABEL,
  formatSize,
} from '@/lib/cloud/upload-check';
import { cn } from '@/lib/utils';
import { isNameTaken, type UploadItem } from './use-uploads';

// Where a contributor drops files, or picks them with a button. The button is
// the keyboard and touch path; the drop area is a bonus for the mouse.
export function UploadZone({
  onFiles,
  disabled = false,
}: {
  onFiles: (files: File[]) => void;
  disabled?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const hintId = useId();
  const [dragging, setDragging] = useState(false);

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    if (disabled) return;
    onFiles(Array.from(event.dataTransfer.files));
  }

  return (
    <div
      onDragOver={(event) => {
        event.preventDefault();
        if (!disabled) setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      className={cn(
        'flex flex-col items-center gap-3 rounded-md border border-dashed border-line-strong p-5 text-center transition-colors',
        dragging && 'border-accent-text bg-accent-tint',
      )}
    >
      <Upload aria-hidden="true" className="size-6 text-accent-text" />
      <div>
        <p className="text-sm text-ink">
          Glissez des documents ici, ou choisissez-les sur votre appareil.
        </p>
        <p id={hintId} className="mt-1 text-xs text-muted">
          50&nbsp;Mo maximum par fichier. Formats acceptés : {ACCEPTED_LABEL}.
        </p>
      </div>
      <Button
        type="button"
        variant="outline"
        onClick={() => input.current?.click()}
        disabled={disabled}
        aria-describedby={hintId}
      >
        Choisir des fichiers
      </Button>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        accept={ACCEPT_ATTRIBUTE}
        tabIndex={-1}
        onChange={(event) => {
          onFiles(Array.from(event.target.files ?? []));
          // The same file can be picked again right after.
          event.target.value = '';
        }}
      />
    </div>
  );
}

// One line per file: its state, and a bar while it moves. Errors are read out
// by the single live region of the uploads (`UploadsProvider`); the list
// itself is silent, so nothing is announced twice.
export function UploadList({
  items,
  onClear,
  onCancel,
}: {
  items: UploadItem[];
  onClear: () => void;
  onCancel: (id: number) => void;
}) {
  const finished = items.some(
    (i) => i.status === 'done' || i.status === 'error',
  );
  return (
    <div>
      {items.length > 0 ? (
        <>
          <ul className="space-y-2">
            {items.map((item) => (
              <li
                key={item.id}
                className="rounded-sm border border-line bg-surface px-3 py-2"
              >
                <div className="flex items-center gap-2 text-sm">
                  {item.status === 'done' ? (
                    <CheckCircle2
                      aria-hidden="true"
                      className="size-4 shrink-0 text-bar-1"
                    />
                  ) : item.status === 'error' ? (
                    <TriangleAlert
                      aria-hidden="true"
                      className="size-4 shrink-0 text-bar-5"
                    />
                  ) : null}
                  <span className="min-w-0 flex-1 truncate" title={item.name}>
                    {item.name}
                  </span>
                  <span className="shrink-0 text-xs text-muted">
                    {formatSize(item.size)}
                  </span>
                </div>
                {item.status === 'queued' ? (
                  <p className="mt-1 text-xs text-muted">En attente…</p>
                ) : null}
                {item.status === 'sending' ? (
                  <ProgressBar
                    className="mt-2"
                    label={`Envoi de ${item.name}`}
                    percent={item.percent}
                    text={`${item.percent}\u00a0%`}
                  />
                ) : null}
                {item.status === 'queued' || item.status === 'sending' ? (
                  <Button
                    type="button"
                    variant="link-muted"
                    size="inline"
                    className="mt-1 text-xs"
                    onClick={() => onCancel(item.id)}
                  >
                    Annuler
                    <span className="sr-only"> l’envoi de {item.name}</span>
                  </Button>
                ) : null}
                {item.status === 'checking' ? (
                  <p className="mt-1 text-xs text-muted">
                    Vérification du fichier…
                  </p>
                ) : null}
                {item.status === 'done' ? (
                  <p className="mt-1 text-xs text-ink-soft">
                    {item.version && item.version > 1
                      ? `Version ${item.version} ajoutée.`
                      : 'Envoyé.'}
                  </p>
                ) : null}
                {item.status === 'error' ? (
                  <p className="mt-1 text-xs text-bar-5">
                    {item.message}
                    {isNameTaken(item.message)
                      ? ' Pour ajouter une nouvelle version, ouvrez le document existant.'
                      : ''}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
          {finished ? (
            <Button
              type="button"
              variant="link-muted"
              size="inline"
              className="mt-2 text-xs"
              onClick={onClear}
            >
              Effacer la liste
            </Button>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
