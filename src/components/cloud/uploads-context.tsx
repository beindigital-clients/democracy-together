'use client';

import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useUploadManager, type UploadManager } from './use-uploads';

const UploadsContext = createContext<UploadManager | null>(null);

// The one upload manager of the cloud space. It must sit ABOVE everything
// that can be switched away (folder view, trash, panels), and below the
// session context it reads the token from.
export function UploadsProvider({ children }: { children: ReactNode }) {
  const manager = useUploadManager();
  const { items, busy, announcement, add, cancel, clearFinished } = manager;
  const value = useMemo(
    () => ({ items, busy, announcement, add, cancel, clearFinished }),
    [items, busy, announcement, add, cancel, clearFinished],
  );
  return (
    <UploadsContext.Provider value={value}>
      {/* The single spoken outcome of the uploads (the list stays silent). */}
      <p role="status" className="sr-only">
        {announcement}
      </p>
      {children}
    </UploadsContext.Provider>
  );
}

export function useUploads(): UploadManager {
  const value = useContext(UploadsContext);
  if (!value) throw new Error('useUploads must be used inside <CloudSpace>.');
  return value;
}
