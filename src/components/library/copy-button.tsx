'use client';

import { useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';

// "Copy to clipboard" button (shadcn `Button`, whose `variant` and `size`
// the caller picks) with inline visual feedback (the label becomes "Copié"
// for ~1.4 s). aria-live announces the outcome to screen readers.
//
// When the browser refuses the clipboard (permission denied, insecure
// context), the button used to stay silent and the reader believed the text
// was copied (QA INT-020). It now shows `failedLabel` and, when
// `selectTargetId` names the element that displays the text, selects that
// text so the reader can copy it by hand (Ctrl+C / ⌘+C).
export function CopyButton({
  text,
  children,
  copiedLabel,
  failedLabel,
  selectTargetId,
  className,
  variant = 'outline',
  size,
}: {
  text: string;
  children: ReactNode;
  copiedLabel: string;
  failedLabel: string;
  selectTargetId?: string;
  className?: string;
  variant?: ComponentProps<typeof Button>['variant'];
  size?: ComponentProps<typeof Button>['size'];
}) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function show(next: 'copied' | 'failed', ms: number) {
    setState(next);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setState('idle'), ms);
  }

  function selectFallback() {
    if (!selectTargetId) return;
    const target = document.getElementById(selectTargetId);
    const selection = window.getSelection();
    if (!target || !selection) return;
    selection.removeAllRanges();
    selection.selectAllChildren(target);
  }

  async function onClick() {
    try {
      if (!navigator.clipboard) throw new Error('clipboard unavailable');
      await navigator.clipboard.writeText(text);
      show('copied', 1400);
    } catch {
      selectFallback();
      show('failed', 4000);
    }
  }

  return (
    <Button
      type="button"
      variant={variant}
      size={size}
      onClick={onClick}
      className={className}
      aria-live="polite"
    >
      {state === 'copied'
        ? copiedLabel
        : state === 'failed'
          ? failedLabel
          : children}
    </Button>
  );
}
