'use client';

import { useState } from 'react';
import { useMutation, useQuery } from 'convex/react';
import { useTranslations } from 'next-intl';
import { api } from '@convex/_generated/api';
import type { Id } from '@convex/_generated/dataModel';
import { KOHOP_BOUNDS } from '@convex/lib/kohop';
import { useActionFeedback } from '@/components/admin/action-feedback';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ReasonDialog } from './reason-dialog';
import { useKohopError } from './use-kohop';

// The review chief's view of a text's photographs. Hiding is one move with a
// reason: the picture disappears from every reader's screen at once and the
// alternative text shows in its place. The cleanup deletes the file a day later:
// until then it can be shown again in one move, after that it cannot. Both
// moves are written to the audit log. The section renders nothing while the
// text has no photograph.

export function ImageModeration({
  contributionId,
  canAct,
}: {
  contributionId: Id<'kohopContributions'>;
  canAct: boolean;
}) {
  const t = useTranslations('kohop');
  const errorMessage = useKohopError();
  const notify = useActionFeedback();
  const images = useQuery(api.kohopImages.forReading, { contributionId });
  const setHidden = useMutation(api.kohopImages.setHidden);
  const [target, setTarget] = useState<Id<'kohopImages'> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!images || images.length === 0) return null;

  async function run(
    imageId: Id<'kohopImages'>,
    hidden: boolean,
    reason: string | undefined,
    done: string,
  ) {
    setBusy(true);
    setError('');
    try {
      await setHidden({ imageId, hidden, ...(reason ? { reason } : {}) });
      setTarget(null);
      notify(done);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const aimed = images.find((i) => i.id === target);

  return (
    <section
      aria-labelledby="kohop-images"
      className="mt-6 rounded-md border border-line bg-surface p-5 sm:p-6"
    >
      <h2 id="kohop-images" className="font-display text-xl text-ink">
        {t('imagesTitle')}
      </h2>
      {/* A refusal of "show again" (the dialog only carries the "hide" ones). */}
      {error && target === null ? (
        <p role="alert" className="mt-3 text-sm text-bar-5">
          {error}
        </p>
      ) : null}
      <ul className="mt-3 space-y-2">
        {images.map((img) => (
          <li
            key={img.id}
            className="flex items-center gap-3 rounded-md border border-line bg-paper p-2"
          >
            {img.url ? (
              // A plain <img>: a storage address of the backend, allowed by the CSP.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={img.url}
                alt=""
                loading="lazy"
                className="size-16 shrink-0 rounded-sm border border-line object-cover"
              />
            ) : (
              <div className="flex size-16 shrink-0 items-center justify-center rounded-sm border border-dashed border-line text-center text-[10px] text-muted">
                {t('imageHiddenShort')}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm text-ink">{img.alt}</p>
              <p className="truncate text-xs text-muted">{img.credit}</p>
              <div className="mt-1">
                <Badge variant="default" size="label">
                  {t(img.kind === 'cover' ? 'imageKindCover' : 'imageKindBody')}
                </Badge>
                {img.hidden ? (
                  <Badge variant="pending" size="label" className="ms-1.5">
                    {t('imageHiddenBadge')}
                  </Badge>
                ) : null}
              </div>
            </div>
            {canAct ? (
              img.hidden ? (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={busy}
                  aria-label={`${t('imageShow')} : ${img.alt}`}
                  onClick={() =>
                    void run(img.id, false, undefined, t('imageShown'))
                  }
                >
                  {t('imageShow')}
                </Button>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={busy}
                  aria-label={`${t('imageHide')} : ${img.alt}`}
                  onClick={() => {
                    setError('');
                    setTarget(img.id);
                  }}
                >
                  {t('imageHide')}
                </Button>
              )
            ) : null}
          </li>
        ))}
      </ul>
      <ReasonDialog
        open={target !== null}
        title={t('imageHideTitle', { alt: aimed?.alt ?? '' })}
        description={t('imageHideDescription')}
        confirmLabel={t('imageHideConfirm')}
        reasonLabel={t('imageHideReasonLabel')}
        reasonHint={t('reasonHint', { min: KOHOP_BOUNDS.reason.min })}
        minLength={KOHOP_BOUNDS.reason.min}
        pending={busy}
        error={error}
        onConfirm={(reason) => {
          if (target) void run(target, true, reason, t('imageHidden'));
        }}
        onCancel={() => setTarget(null)}
      />
    </section>
  );
}
