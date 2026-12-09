'use client';

import type { ComponentProps, ReactNode } from 'react';
import { Button } from '@/components/ui/button';

// Saves `text` as a file named `fileName`, built in the browser: the
// citation strings are already on the page, no request is needed. Used for
// the RIS export, which a reference manager (Zotero, EndNote) imports as a
// FILE — the button used to copy the text instead (QA FON-106).
export function DownloadTextButton({
  text,
  fileName,
  mimeType = 'text/plain',
  children,
  className,
  variant = 'outline',
  size,
}: {
  text: string;
  fileName: string;
  mimeType?: string;
  children: ReactNode;
  className?: string;
  variant?: ComponentProps<typeof Button>['variant'];
  size?: ComponentProps<typeof Button>['size'];
}) {
  function onClick() {
    const url = URL.createObjectURL(
      new Blob([text], { type: `${mimeType};charset=utf-8` }),
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    // Revoked on the next task: some browsers start the download only after
    // the click handler returns.
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  return (
    <Button
      type="button"
      variant={variant}
      size={size}
      onClick={onClick}
      className={className}
    >
      {children}
    </Button>
  );
}
