'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { FunctionReturnType } from 'convex/server';
import type { api } from '@convex/_generated/api';
import type { Id } from '@convex/_generated/dataModel';
import { KOHOP_IMAGE_BOUNDS } from '@convex/lib/kohopImages';
import { Button } from '@/components/ui/button';
import { ImageUploader } from './image-uploader';

// The author's photographs, in the editor: the ones in the text (inserted as
// `![alt](img:ID)` at the caret) and the cover (one per text).

export type AuthorImage = FunctionReturnType<
  typeof api.kohopImages.mine
>[number];

function Thumb({ image }: { image: AuthorImage }) {
  const t = useTranslations('kohop');
  if (!image.url) {
    return (
      <div className="flex size-16 shrink-0 items-center justify-center rounded-sm border border-dashed border-line bg-surface-2 p-1 text-center text-[10px] text-muted">
        {t('imageHiddenShort')}
      </div>
    );
  }
  return (
    // A plain <img>: a storage address of the backend, allowed by the CSP.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={image.url}
      alt=""
      loading="lazy"
      className="size-16 shrink-0 rounded-sm border border-line object-cover"
    />
  );
}

/** Photographs to put in the text: send a new one, or insert one already sent. */
export function BodyImagePanel({
  contributionId,
  images,
  lang,
  usedInText,
  onInsert,
  disabled,
}: {
  contributionId: Id<'kohopContributions'>;
  images: readonly AuthorImage[];
  lang: string;
  // How many images the text names now (the limit is per version).
  usedInText: number;
  // Receives the Markdown block to put at the caret.
  onInsert: (markdown: string) => void;
  disabled?: boolean;
}) {
  const t = useTranslations('kohop');
  const mine = images.filter((i) => i.kind === 'body' && !i.hidden);
  const full = usedInText >= KOHOP_IMAGE_BOUNDS.maxInText;
  const insert = (img: AuthorImage) => onInsert(`![${img.alt}](img:${img.id})`);

  return (
    <section
      aria-label={t('imagePanelTitle')}
      className="space-y-4 border border-b-0 border-line bg-surface-2 p-4"
    >
      <p className="text-sm text-ink-soft">
        {t('imagePanelLead', {
          used: usedInText,
          max: KOHOP_IMAGE_BOUNDS.maxInText,
        })}
      </p>
      {full ? (
        <p className="text-sm text-bar-5">{t('imageLimitReached')}</p>
      ) : null}
      {mine.length > 0 ? (
        <ul className="space-y-2">
          {mine.map((img) => (
            <li
              key={img.id}
              className="flex items-center gap-3 rounded-md border border-line bg-surface p-2"
            >
              <Thumb image={img} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm text-ink">{img.alt}</p>
                <p className="truncate text-xs text-muted">{img.credit}</p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={disabled || full}
                aria-label={`${t('imageInsert')} : ${img.alt}`}
                onClick={() => insert(img)}
              >
                {t('imageInsert')}
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">{t('imageNone')}</p>
      )}
      {!disabled && !full ? (
        <ImageUploader
          contributionId={contributionId}
          kind="body"
          lang={lang}
          // Put it in the text at once: that is what the author came to do.
          onDone={(id, alt) => onInsert(`![${alt}](img:${id})`)}
        />
      ) : null}
    </section>
  );
}

/** The cover photograph: choose, replace or remove. One per text. */
export function CoverField({
  contributionId,
  images,
  coverId,
  lang,
  onChange,
  disabled,
}: {
  contributionId: Id<'kohopContributions'>;
  images: readonly AuthorImage[];
  coverId: Id<'kohopImages'> | undefined;
  lang: string;
  onChange: (id: Id<'kohopImages'> | undefined) => void;
  disabled?: boolean;
}) {
  const t = useTranslations('kohop');
  const [replacing, setReplacing] = useState(false);
  const current = images.find((i) => i.id === coverId);
  const others = images.filter(
    (i) => i.kind === 'cover' && !i.hidden && i.id !== coverId,
  );

  return (
    <fieldset className="space-y-3" disabled={disabled}>
      <legend className="text-sm font-medium text-ink">
        {t('coverTitle')}
      </legend>
      <p className="text-sm text-muted">{t('coverLead')}</p>
      {current ? (
        <div className="flex items-center gap-3 rounded-md border border-line bg-surface p-2">
          <Thumb image={current} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm text-ink">{current.alt}</p>
            <p className="truncate text-xs text-muted">{current.credit}</p>
          </div>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => onChange(undefined)}
          >
            {t('coverRemove')}
          </Button>
        </div>
      ) : (
        <p className="text-sm text-muted">{t('coverNone')}</p>
      )}
      {others.length > 0 ? (
        <ul className="space-y-2">
          {others.map((img) => (
            <li
              key={img.id}
              className="flex items-center gap-3 rounded-md border border-line bg-surface p-2"
            >
              <Thumb image={img} />
              <p className="min-w-0 flex-1 truncate text-sm text-ink">
                {img.alt}
              </p>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                aria-label={`${t('coverUse')} : ${img.alt}`}
                onClick={() => onChange(img.id)}
              >
                {t('coverUse')}
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      {replacing || !current ? (
        <ImageUploader
          contributionId={contributionId}
          kind="cover"
          lang={lang}
          onDone={(id) => {
            setReplacing(false);
            onChange(id);
          }}
        />
      ) : (
        <Button
          type="button"
          size="sm"
          variant="secondary"
          onClick={() => setReplacing(true)}
        >
          {t('coverReplace')}
        </Button>
      )}
    </fieldset>
  );
}
