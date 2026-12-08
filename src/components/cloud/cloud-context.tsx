'use client';

import { createContext, useCallback, useContext } from 'react';
import { cloudErrorMessage, isUnauthenticated } from '@/lib/cloud/errors';
import type { CloudRole } from '@/lib/cloud/labels';

// What every component under the signed-in view needs: the token to pass to
// each Convex call, who is signed in, and how to drop the session.
export type CloudContextValue = {
  token: string;
  email: string;
  role: CloudRole;
  /** Drops the session. `involuntary`: the sign-in step says why. */
  end: (involuntary?: boolean) => void;
};

export const CloudContext = createContext<CloudContextValue | null>(null);

export function useCloud(): CloudContextValue {
  const value = useContext(CloudContext);
  if (!value) throw new Error('useCloud must be used inside <CloudSpace>.');
  return value;
}

export type RunResult<T> =
  { ok: true; value: T } | { ok: false; message: string };

/**
 * Runs one backend call and turns a refusal into a French sentence. A refusal
 * for lack of session (`UNAUTHENTICATED`) also ends the session on the client,
 * which brings the sign-in step back.
 */
export function useCloudRun() {
  const { end } = useCloud();
  return useCallback(
    async <T,>(call: () => Promise<T>): Promise<RunResult<T>> => {
      try {
        return { ok: true, value: await call() };
      } catch (error) {
        if (isUnauthenticated(error)) end(true);
        return { ok: false, message: cloudErrorMessage(error) };
      }
    },
    [end],
  );
}
