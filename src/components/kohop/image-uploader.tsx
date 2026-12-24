'use client';

import { useRef, useState } from 'react';
import { useAction, useMutation } from 'convex/react';
import { useTranslations } from 'next-intl';
import { api } from '@convex/_generated/api';
import type { Id } from '@convex/_generated/dataModel';
import {
  KOHOP_IMAGE_BOUNDS,
  KOHOP_IMAGE_TYPES,
  type KohopImageKind,
} from '@convex/lib/kohopImages';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Field, FormError, TextField } from '@/components/ui/field';
import { FilePicker } from '@/components/ui/file-picker';
import { ProgressBar } from '@/components/ui/progress-bar';
import { prepareImage } from '@/lib/image-prepare';
import { UPLOAD_FAILED, uploadWithProgress } from '@/lib/upload';
import { useKohopError } from './use-kohop';

// Sending one photograph: the file, its alternative text, its credit line, and
// the author's declaration of rights. The browser first shrinks the photo and
// strips its hidden data (place, device); the server then reads the first bytes
// to know the real type and refuses anything else.

const ACCEPT = KOHOP_IMAGE_TYPES.join(',');
// What the browser could not read.
const DECODE_FAILED = 'image-decode-failed';

export function ImageUploader({
  contributionId,
  kind,
  lang,
  onDone,
}: {
  contributionId: Id<'kohopContributions'>;
  kind: KohopImageKind;
  // The language the text is written in: the alt text and credit follow it.
  lang: string;
  // The new image's id, and the alternative text as it was saved.
  onDone: (id: Id<'kohopImages'>, alt: string) => void;
}) {
  const t = useTranslations('kohop');
  const errorMessage = useKohopError();
  const generateUploadUrl = useMutation(api.kohopImages.generateUploadUrl);
  const register = useAction(api.kohopImages.register);
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [alt, setAlt] = useState('');
  const [credit, setCredit] = useState('');
  const [rights, setRights] = useState(false);
  const [busy, setBusy] = useState(false);
  const [percent, setPercent] = useState<number | null>(null);
  const [error, setError] = useState('');

  const ready =
    file !== null && alt.trim() !== '' && credit.trim() !== '' && rights;

  async function send() {
    if (!file || busy) return;
    setBusy(true);
    setError('');
    setPercent(null);
    try {
      const prepared = await prepareImage(file);
      if (!prepared) throw new Error(DECODE_FAILED);
      if (prepared.blob.size > KOHOP_IMAGE_BOUNDS.maxBytes) {
        throw Object.assign(new Error('FILE_TOO_LARGE'), {
          data: 'FILE_TOO_LARGE',
        });
      }
      const url = await generateUploadUrl({ contributionId });
      const json = await uploadWithProgress<{ storageId: Id<'_storage'> }>({
        url,
        file: prepared.blob,
        contentType: prepared.contentType,
        onProgress: (p) => setPercent(p.percent),
      });
      const id = await register({
        contributionId,
        storageId: json.storageId,
        kind,
        alt,
        credit,
        rightsDeclared: rights,
      });
      const savedAlt = alt.trim();
      setFile(null);
      setAlt('');
      setCredit('');
      setRights(false);
      if (fileRef.current) fileRef.current.value = '';
      onDone(id, savedAlt);
    } catch (err) {
      const message = err instanceof Error ? err.message : '';
      setError(
        message === DECODE_FAILED
          ? t('imageErrDecode')
          : message === UPLOAD_FAILED
            ? t('imageErrUpload')
            : errorMessage(err),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4 rounded-md border border-line bg-surface p-4">
      <Field
        label={t('imageFile')}
        hint={t('imageFileHint', {
          max: Math.round(KOHOP_IMAGE_BOUNDS.maxBytes / (1024 * 1024)),
          side: KOHOP_IMAGE_BOUNDS.maxSidePx,
        })}
      >
        {(control) => (
          <FilePicker
            {...control}
            ref={fileRef}
            accept={ACCEPT}
            disabled={busy}
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            chooseLabel={t('imageChoose')}
            emptyLabel={t('imageEmpty')}
            fileName={file?.name}
          />
        )}
      </Field>
      <TextField
        label={t('imageAlt')}
        hint={t('imageAltHint')}
        value={alt}
        lang={lang}
        dir="auto"
        maxLength={KOHOP_IMAGE_BOUNDS.alt.max}
        disabled={busy}
        onChange={(e) => setAlt(e.target.value.replace(/[[\]\n\r]/g, ' '))}
      />
      <TextField
        label={t('imageCredit')}
        hint={t('imageCreditHint')}
        value={credit}
        lang={lang}
        dir="auto"
        maxLength={KOHOP_IMAGE_BOUNDS.credit.max}
        disabled={busy}
        onChange={(e) => setCredit(e.target.value)}
      />
      <label className="flex items-start gap-3 text-sm text-ink">
        <Checkbox
          className="mt-0.5"
          checked={rights}
          disabled={busy}
          onCheckedChange={(c) => setRights(c === true)}
        />
        <span>{t('imageRights')}</span>
      </label>
      {busy ? (
        <ProgressBar
          label={t('imageUploading')}
          percent={percent}
          text={percent === null ? t('imagePreparing') : `${percent} %`}
        />
      ) : null}
      {error ? <FormError>{error}</FormError> : null}
      <Button type="button" onClick={send} disabled={!ready || busy}>
        {busy ? t('imageUploading') : t('imageUpload')}
      </Button>
    </div>
  );
}
