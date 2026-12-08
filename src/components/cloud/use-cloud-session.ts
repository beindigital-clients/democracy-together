'use client';

import { useEffect, useSyncExternalStore } from 'react';
import {
  clearStoredSession,
  msUntilExpiry,
  readStoredSession,
  SESSION_KEY,
  writeStoredSession,
  type CloudSessionData,
} from '@/lib/cloud/session-storage';

// The guest's session, as a tiny external store.
//
// `undefined` means "not read yet": the server render and the first client
// render know nothing about browser storage, so the page shows a placeholder
// instead of flashing the sign-in form at someone who is already signed in.
// `null` means "nobody is signed in".
//
// The token also lives in memory, so a browser that refuses storage still
// works for the current visit. The `storage` event keeps two tabs in step:
// signing out in one signs out the other.

let current: CloudSessionData | null | undefined;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function getSnapshot(): CloudSessionData | null | undefined {
  if (current === undefined) current = readStoredSession();
  return current;
}

function getServerSnapshot(): undefined {
  return undefined;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  function onStorage(event: StorageEvent) {
    if (event.key !== null && event.key !== SESSION_KEY) return;
    current = readStoredSession();
    emit();
  }
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

function start(session: CloudSessionData) {
  current = session;
  writeStoredSession(session);
  emit();
}

function end() {
  current = null;
  clearStoredSession();
  emit();
}

export function useCloudSession() {
  const session = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerSnapshot,
  );
  return { session, start, end };
}

/**
 * Signs the guest out on the client when the session reaches its end time,
 * and again when a sleeping tab wakes up after it (timers are paused in
 * background tabs). The server enforces the end on its own, on every call.
 */
export function useSessionExpiry(
  session: CloudSessionData | null | undefined,
  onExpire: () => void,
) {
  const expiresAt = session?.expiresAt;
  useEffect(() => {
    if (expiresAt === undefined) return;
    let timer: number | undefined;
    // The delay is clamped to what `setTimeout` accepts, and a timer that
    // fires before the end time (a clamped one, or a clock that moved) is
    // armed again instead of ending the session early.
    function arm() {
      const left = expiresAt! - Date.now();
      if (left <= 0) {
        onExpire();
        return;
      }
      timer = window.setTimeout(arm, msUntilExpiry(expiresAt!, Date.now()));
    }
    arm();
    function onVisible() {
      if (document.visibilityState === 'visible' && Date.now() >= expiresAt!) {
        onExpire();
      }
    }
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [expiresAt, onExpire]);
}
