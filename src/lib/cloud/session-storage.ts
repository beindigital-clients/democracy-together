// CLOUD SPACE — the guest's session token, kept in the browser.
//
// The token lives in `localStorage` under one key, as JSON `{ token,
// expiresAt }`. Browser storage is a convenience that can fail: it can throw
// (private window, blocked site data), come back empty, or hold garbage left
// by another version. Every access is wrapped, and a stored value is trusted
// only after `parseSession` has validated its shape and its end time. The
// page also keeps the session in React state, so it still works for the
// current visit when storage is unavailable.

export const SESSION_KEY = 'dt-cloud-session';

export type CloudSessionData = { token: string; expiresAt: number };

// The server issues 256-bit tokens, hex encoded (convex/lib/cloud.ts).
const TOKEN_SHAPE = /^[0-9a-f]{64}$/;

/** Validated session, or null when the value is missing, malformed or ended. */
export function parseSession(
  raw: string | null | undefined,
  now: number,
): CloudSessionData | null {
  if (!raw) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof value !== 'object' || value === null) return null;
  const { token, expiresAt } = value as Record<string, unknown>;
  if (typeof token !== 'string' || !TOKEN_SHAPE.test(token)) return null;
  if (typeof expiresAt !== 'number' || !Number.isFinite(expiresAt)) return null;
  if (expiresAt <= now) return null;
  return { token, expiresAt };
}

export function serializeSession(session: CloudSessionData): string {
  return JSON.stringify({ token: session.token, expiresAt: session.expiresAt });
}

/** Stored session still valid at `now`; a stale or broken entry is removed. */
export function readStoredSession(now = Date.now()): CloudSessionData | null {
  try {
    const raw = globalThis.localStorage?.getItem(SESSION_KEY);
    const session = parseSession(raw, now);
    if (!session && raw) clearStoredSession();
    return session;
  } catch {
    return null;
  }
}

export function writeStoredSession(session: CloudSessionData): void {
  try {
    globalThis.localStorage?.setItem(SESSION_KEY, serializeSession(session));
  } catch {
    // Storage unavailable: the session lives in memory for this visit only.
  }
}

export function clearStoredSession(): void {
  try {
    globalThis.localStorage?.removeItem(SESSION_KEY);
  } catch {
    // Nothing to clear if storage cannot be reached.
  }
}

// `setTimeout` stores its delay on 32 bits: a larger one fires at once.
const MAX_TIMER_MS = 2 ** 31 - 1;

/** Delay before the session ends, clamped to what `setTimeout` accepts. */
export function msUntilExpiry(expiresAt: number, now: number): number {
  return Math.min(Math.max(0, expiresAt - now), MAX_TIMER_MS);
}
