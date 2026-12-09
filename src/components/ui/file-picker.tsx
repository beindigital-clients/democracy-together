'use client';

import { useId, type ComponentProps } from 'react';
import { Paperclip } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

// FILE PICKER in the site's colours and language (QA VIS-015). The browser's
// own control reads "Choose File / No file chosen" in the BROWSER's language
// and ignores the design system. The native input stays — it is what the
// keyboard reaches, what `required` validates and what the form reads — but
// it is visually hidden INSIDE a styled <label>, which opens the file dialog;
// the chosen file's name (or a localized "no file") sits beside it.
//
// Meant as the control of a `Field` (which names the input and wires its
// hint and error). Keyboard focus lands on the hidden input: the `has-[…]`
// outline puts the focus indicator on the visible button (RGAA 10.7).
export function FilePicker({
  chooseLabel,
  emptyLabel,
  fileName,
  className,
  id,
  'aria-describedby': describedBy,
  ...input
}: Omit<ComponentProps<'input'>, 'type' | 'className'> & {
  /** The button text ("Choisir un fichier"). */
  chooseLabel: string;
  /** Shown while no file is chosen. */
  emptyLabel: string;
  fileName: string | null | undefined;
  className?: string;
}) {
  const fallbackId = useId();
  const inputId = id ?? fallbackId;
  const statusId = `${inputId}-file`;
  return (
    <div className={cn('flex flex-wrap items-center gap-3', className)}>
      <label
        className={cn(
          buttonVariants({ variant: 'outline' }),
          'relative min-h-11 cursor-pointer has-[input:focus-visible]:outline has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-accent-text has-[input[aria-invalid=true]]:border-bar-5',
        )}
      >
        <input
          {...input}
          id={inputId}
          type="file"
          aria-describedby={cn(describedBy, statusId)}
          className="sr-only"
        />
        <Paperclip aria-hidden="true" />
        {/* Hidden from the accessible name: the `Field` label already names
            the input, and a second label would be read after it. */}
        <span aria-hidden="true">{chooseLabel}</span>
      </label>
      <span
        id={statusId}
        aria-live="polite"
        className="min-w-0 wrap-anywhere text-sm text-ink-soft"
      >
        {fileName || emptyLabel}
      </span>
    </div>
  );
}
