'use client';

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  type ReactNode,
} from 'react';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { FormError } from '@/components/ui/field';
import { lockBodyScroll } from '@/lib/cloud/scroll-lock';
import { cn } from '@/lib/utils';

// A modal built on the native `<dialog>` element.
//
// `showModal()` gives, with no code of ours: a focus trap, Escape to close,
// an inert page behind, and focus returned to what opened it. It also puts the
// dialog in the browser's TOP LAYER, in the order of the calls: a dialog
// opened from another dialog (rename from the document panel) sits above it.
// That is why the cloud space does not use the site's `ConfirmDialog`: a
// portal under `<body>` would stay BEHIND a native dialog.
//
// FOCUS. The `autofocus` attribute does nothing once a dialog is opened by
// script, so the element that must take focus carries `data-autofocus` and is
// focused here, right after `showModal()`.
//
// BACKDROP. A click closes the modal only when it BOTH started and ended on the
// dialog element itself (the wrapper inside fills it, so this means the
// backdrop or the dialog's own edge): a text selection that starts inside and
// is released outside does not close it.
//
// CLOSING. `onClose` is called once per closing, whoever started it: the
// native `close` event that follows our own `dialog.close()` is swallowed.
const CLOSE_LABEL = 'Fermer';

export function CloudModal({
  open,
  onClose,
  title,
  variant = 'center',
  closeDisabled = false,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  variant?: 'center' | 'drawer';
  closeDisabled?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  // The close event our own `dialog.close()` is about to fire.
  const closingByCode = useRef(false);
  const pressedOnBackdrop = useRef(false);
  const closeDisabledRef = useRef(closeDisabled);

  useLayoutEffect(() => {
    closeDisabledRef.current = closeDisabled;
  }, [closeDisabled]);

  // A layout effect, so a modal that closes never paints once with no content.
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      closingByCode.current = false;
      dialog.showModal();
      dialog.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    }
    if (!open && dialog.open) {
      closingByCode.current = true;
      dialog.close();
    }
  }, [open]);

  // The page behind does not scroll while a modal is open. One shared lock:
  // two modals closing in the same commit must leave the page free.
  useEffect(() => {
    if (!open) return;
    return lockBodyScroll();
  }, [open]);

  function onNativeClose() {
    if (closingByCode.current) {
      closingByCode.current = false;
      return;
    }
    const dialog = ref.current;
    // Some browsers close a dialog on a second Escape even though the first
    // one was cancelled. While closing is not allowed, it comes back.
    if (closeDisabledRef.current && dialog && !dialog.open) {
      dialog.showModal();
      return;
    }
    onClose();
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onNativeClose}
      onCancel={(event) => {
        if (closeDisabled) event.preventDefault();
      }}
      onPointerDown={(event) => {
        pressedOnBackdrop.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        const backdrop =
          event.target === event.currentTarget && pressedOnBackdrop.current;
        pressedOnBackdrop.current = false;
        if (backdrop && !closeDisabled) onClose();
      }}
      className={cn(
        'm-auto max-h-[calc(100dvh-2rem)] overflow-y-auto border border-line bg-surface p-0 text-ink shadow-pop backdrop:bg-ink/40 backdrop:backdrop-blur-sm',
        variant === 'center' && 'w-[min(32rem,calc(100vw-2rem))] rounded-md',
        variant === 'drawer' &&
          'ms-auto me-0 h-dvh max-h-dvh w-[min(34rem,100vw)] rounded-none border-y-0 border-e-0',
      )}
    >
      {open ? (
        <div className="min-h-full p-5 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <h2 id={titleId} className="font-display text-xl break-words">
              {title}
            </h2>
            <Button
              type="button"
              variant="subtle"
              size="icon-sm"
              onClick={onClose}
              disabled={closeDisabled}
              aria-label={CLOSE_LABEL}
            >
              <X aria-hidden="true" />
            </Button>
          </div>
          <div className="mt-4">{children}</div>
        </div>
      ) : null}
    </dialog>
  );
}

/** A question with two answers, for the actions that cannot be undone by hand. */
export function ConfirmModal({
  open,
  title,
  description,
  confirmLabel,
  destructive = false,
  pending = false,
  error,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description?: ReactNode;
  confirmLabel: string;
  destructive?: boolean;
  pending?: boolean;
  error?: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <CloudModal
      open={open}
      onClose={onCancel}
      title={title}
      closeDisabled={pending}
    >
      {description ? (
        <p className="text-sm leading-relaxed text-ink-soft">{description}</p>
      ) : null}
      <FormError className="mt-3">{error}</FormError>
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          onClick={onCancel}
          disabled={pending}
          // Focus lands on the safe answer (see `data-autofocus` in
          // CloudModal): Enter must not confirm.
          data-autofocus
        >
          Annuler
        </Button>
        <Button
          type="button"
          variant={destructive ? 'destructive' : 'default'}
          onClick={onConfirm}
          disabled={pending}
        >
          {confirmLabel}
        </Button>
      </div>
    </CloudModal>
  );
}
