'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useAction, useMutation } from 'convex/react';
import { api } from '@convex/_generated/api';
import type { Id } from '@convex/_generated/dataModel';
import { messageForCode } from '@/lib/cloud/errors';
import {
  checkUploadFile,
  checkVersionFile,
  uploadName,
} from '@/lib/cloud/upload-check';
import { useCloud, useCloudRun } from './cloud-context';

// Sending files, one after the other — for the WHOLE cloud space.
//
// ONE manager lives in `CloudSpace` (see `uploads-context.tsx`), above the
// folder view, the trash and every panel. A file in flight therefore survives
// opening a folder, switching to the trash, or a view that fails and is
// replaced. The upload zone and the document panel's "Nouvelle version" both
// feed the same queue, which sends strictly one file at a time.
//
// An upload takes three steps (convex/cloudFiles.ts):
//   1. `generateUploadUrl`  a one-shot address to send the bytes to;
//   2. a POST of the file to that address, with its own Content-Type: it
//      answers `{ storageId }`. An XMLHttpRequest, not `fetch`, because only
//      it reports progress while sending;
//   3. `attachFile`  the server reads the first bytes, checks the format and
//      records the document (or its next version).
// One at a time keeps the per-guest upload rate limit far away and gives a
// readable order to the list on screen.
//
// The manager is torn down only when the session view goes away (sign-out,
// session end, leaving the page): then the file in flight is aborted, and the
// server discards a blob nobody attached.

export type UploadStatus = 'queued' | 'sending' | 'checking' | 'done' | 'error';

export type UploadItem = {
  id: number;
  name: string;
  size: number;
  status: UploadStatus;
  /** 0-100, while sending. */
  percent: number;
  /** The French sentence, when `status` is `error`. */
  message?: string;
  /** Version number, when a new version was added. */
  version?: number;
  /** Set when the file is a new version of this document. */
  fileId?: Id<'cloudFiles'>;
};

/** Still moving: the page must not be left, nor the panel closed. */
export function isActive(item: UploadItem): boolean {
  return (
    item.status === 'queued' ||
    item.status === 'sending' ||
    item.status === 'checking'
  );
}

// What to do with the files: add documents to a folder (`folderId` undefined
// = the root), or add a version to one document.
export type UploadTarget =
  | { kind: 'folder'; folderId?: Id<'cloudFolders'> }
  | { kind: 'version'; fileId: Id<'cloudFiles'>; documentName: string };

const FORMAT_MESSAGE = 'La nouvelle version doit garder le format du document.';
const CANCELLED_MESSAGE = 'Envoi annulé.';
const TIMEOUT_MESSAGE =
  'L’envoi a pris trop de temps. Vérifiez votre connexion, puis réessayez.';
const FAILED_MESSAGE =
  'L’envoi a échoué. Vérifiez votre connexion, puis réessayez.';

// A stalled upload ends instead of hanging: 50 MB in 20 minutes is about
// 40 KB/s, below which a connection is not usable for this anyway.
const UPLOAD_TIMEOUT_MS = 20 * 60 * 1000;

type Job = { id: number; file: File; target: UploadTarget };

export function useUploadManager() {
  const { token } = useCloud();
  const run = useCloudRun();
  const generateUploadUrl = useMutation(api.cloudFiles.generateUploadUrl);
  const attachFile = useAction(api.cloudFiles.attachFile);
  const [items, setItems] = useState<UploadItem[]>([]);
  // What a screen reader hears: one sentence per finished file. It is the ONLY
  // announcement of an upload's outcome (the list itself is silent).
  const [announcement, setAnnouncement] = useState('');
  const queue = useRef<Job[]>([]);
  const working = useRef(false);
  const nextId = useRef(1);
  const xhr = useRef<XMLHttpRequest | null>(null);
  const alive = useRef(true);
  const cancelled = useRef(new Set<number>());
  const lastPercent = useRef(-1);
  // The job being worked on, so a cancel knows what to abort.
  const currentId = useRef<number | null>(null);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      xhr.current?.abort();
      queue.current = [];
    };
  }, []);

  const patch = useCallback((id: number, change: Partial<UploadItem>) => {
    if (!alive.current) return;
    setItems((list) =>
      list.map((item) => (item.id === id ? { ...item, ...change } : item)),
    );
  }, []);

  const fail = useCallback(
    (job: Job, message: string) => {
      patch(job.id, { status: 'error', message });
      if (alive.current) setAnnouncement(`${job.file.name} : ${message}`);
    },
    [patch],
  );

  const send = useCallback(
    (url: string, file: File, onProgress: (percent: number) => void) =>
      new Promise<Id<'_storage'>>((resolve, reject) => {
        const request = new XMLHttpRequest();
        xhr.current = request;
        request.open('POST', url);
        request.timeout = UPLOAD_TIMEOUT_MS;
        request.setRequestHeader(
          'Content-Type',
          file.type || 'application/octet-stream',
        );
        request.upload.onprogress = (event) => {
          if (event.lengthComputable) {
            onProgress(Math.round((event.loaded / event.total) * 100));
          }
        };
        request.onload = () => {
          try {
            const body = JSON.parse(request.responseText) as {
              storageId?: string;
            };
            if (
              request.status >= 200 &&
              request.status < 300 &&
              body.storageId
            ) {
              resolve(body.storageId as Id<'_storage'>);
              return;
            }
          } catch {
            // Falls through to the rejection below.
          }
          reject(new Error('UPLOAD_FAILED'));
        };
        request.onerror = () => reject(new Error('UPLOAD_FAILED'));
        request.ontimeout = () => reject(new Error('UPLOAD_TIMEOUT'));
        request.onabort = () => reject(new Error('UPLOAD_ABORTED'));
        request.send(file);
      }),
    [],
  );

  const process = useCallback(
    async (job: Job) => {
      const { id, file, target } = job;
      if (cancelled.current.has(id)) return fail(job, CANCELLED_MESSAGE);
      const refusal =
        target.kind === 'version'
          ? checkVersionFile(file, target.documentName)
          : checkUploadFile(file);
      if (refusal) {
        return fail(
          job,
          refusal === 'FILE_OTHER_FORMAT'
            ? FORMAT_MESSAGE
            : messageForCode(refusal),
        );
      }

      patch(id, { status: 'sending', percent: 0 });
      const urlResult = await run(() => generateUploadUrl({ token }));
      if (!alive.current) return;
      if (!urlResult.ok) return fail(job, urlResult.message);
      if (cancelled.current.has(id)) return fail(job, CANCELLED_MESSAGE);

      let storageId: Id<'_storage'>;
      lastPercent.current = -1;
      try {
        storageId = await send(urlResult.value, file, (percent) => {
          // A progress event fires many times a second; the screen only moves
          // when the rounded value does.
          if (percent === lastPercent.current) return;
          lastPercent.current = percent;
          patch(id, { percent });
        });
      } catch (error) {
        xhr.current = null;
        if (!alive.current) return;
        const code = error instanceof Error ? error.message : '';
        return fail(
          job,
          code === 'UPLOAD_ABORTED'
            ? CANCELLED_MESSAGE
            : code === 'UPLOAD_TIMEOUT'
              ? TIMEOUT_MESSAGE
              : FAILED_MESSAGE,
        );
      }
      xhr.current = null;
      if (!alive.current) return;

      patch(id, { status: 'checking', percent: 100 });
      const attached = await run(() =>
        attachFile({
          token,
          storageId,
          // A new version is checked against the document's own format.
          name:
            target.kind === 'version' ? target.documentName : uploadName(file),
          ...(target.kind === 'version'
            ? { fileId: target.fileId }
            : target.folderId
              ? { folderId: target.folderId }
              : {}),
        }),
      );
      if (!alive.current) return;
      if (!attached.ok) return fail(job, attached.message);
      patch(id, { status: 'done', version: attached.value.version });
      setAnnouncement(`${file.name} : envoyé.`);
    },
    [attachFile, fail, generateUploadUrl, patch, run, send, token],
  );

  const drain = useCallback(async () => {
    if (working.current) return;
    working.current = true;
    try {
      while (alive.current) {
        const job = queue.current.shift();
        if (!job) break;
        currentId.current = job.id;
        await process(job);
        currentId.current = null;
      }
    } finally {
      working.current = false;
    }
  }, [process]);

  const add = useCallback(
    (files: File[], target: UploadTarget) => {
      if (files.length === 0) return;
      const jobs = files.map((file) => ({
        id: nextId.current++,
        file,
        target,
      }));
      queue.current.push(...jobs);
      setItems((list) => [
        ...list,
        ...jobs.map((job): UploadItem => ({
          id: job.id,
          name: job.file.name,
          size: job.file.size,
          status: 'queued',
          percent: 0,
          ...(job.target.kind === 'version'
            ? { fileId: job.target.fileId }
            : {}),
        })),
      ]);
      void drain();
    },
    [drain],
  );

  // Cancels a file that is waiting or being sent. One that is already being
  // checked by the server is past the point of no return.
  const cancel = useCallback(
    (id: number) => {
      cancelled.current.add(id);
      const waiting = queue.current.find((job) => job.id === id);
      if (waiting) {
        queue.current = queue.current.filter((job) => job.id !== id);
        fail(waiting, CANCELLED_MESSAGE);
      } else if (currentId.current === id) {
        xhr.current?.abort();
      }
    },
    [fail],
  );

  // Clears what is over; what is still moving stays.
  const clearFinished = useCallback(() => {
    setItems((list) => list.filter(isActive));
  }, []);

  const busy = items.some(isActive);

  // Leaving the page would abort the file in flight.
  useEffect(() => {
    if (!busy) return;
    function onBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = '';
    }
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [busy]);

  return { items, busy, announcement, add, cancel, clearFinished };
}

export type UploadManager = ReturnType<typeof useUploadManager>;

/** True when an upload error is worth a hint about existing documents. */
export function isNameTaken(message: string | undefined) {
  return message === messageForCode('NAME_TAKEN');
}
