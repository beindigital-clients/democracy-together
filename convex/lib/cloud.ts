import { sha256Hex, timingSafeEqual } from './totp';

// CLOUD SPACE — constants and pure helpers (convex/cloud*.ts).
//
// The cloud space is the private place where the team and its partners
// exchange documents. Its doors are NOT the site's: a guest has no account and
// no rank, only an e-mail address on a list and a six-digit code (GLOSSARY.md).
// Nothing in this file touches the database, so the rules it carries are
// tested without one.

export const CLOUD_ROLES = ['reader', 'contributor', 'manager'] as const;
export type CloudRole = (typeof CLOUD_ROLES)[number];

const ROLE_RANK: Record<CloudRole, number> = {
  reader: 1,
  contributor: 2,
  manager: 3,
};

export function cloudRoleAtLeast(role: CloudRole, min: CloudRole): boolean {
  return ROLE_RANK[role] >= ROLE_RANK[min];
}

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export const CLOUD_LIMITS = {
  // Verification code: six digits, short-lived, few attempts.
  codeDigits: 6,
  codeTtlMs: 15 * MINUTE,
  codeMaxAttempts: 5,
  // A session ends 30 days after the code was entered, never extended. Long on
  // purpose: a guest should not need a new code every day. Removing a guest
  // ends their sessions at once, whatever time is left.
  sessionTtlMs: 30 * DAY,
  // Files.
  maxFileBytes: 50 * 1024 * 1024,
  nameMaxLength: 200,
  maxFolderDepth: 8,
  // Reads are bounded: the guest list and the lists inside one folder.
  maxGuests: 500,
  maxItemsPerFolder: 500,
  maxVersionsPerFile: 100,
  // An upload nobody attaches is deleted after this delay.
  discardWindowMs: 15 * MINUTE,
} as const;

// Per-address caps on the two public doors. The address is supplied by the
// caller, so these bound an honest actor; the per-IP and global caps
// (`PUBLIC_FORM_LIMITS.cloudAccess`) bound a script.
export const CLOUD_RATE_LIMITS = {
  codeSend: { max: 5, windowMs: HOUR },
  codeVerify: { max: 20, windowMs: HOUR },
  upload: { max: 60, windowMs: HOUR },
} as const;

/** Six random digits (Web Crypto, available in the Convex runtime). */
export function generateCloudCode(): string {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return (a[0] % 10 ** CLOUD_LIMITS.codeDigits)
    .toString()
    .padStart(CLOUD_LIMITS.codeDigits, '0');
}

export function randomHex(bytes: number): string {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return [...a].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** 256-bit session token, hex. Only its hash is stored. */
export function generateSessionToken(): string {
  return randomHex(32);
}

/** Hash of a session token, as stored. */
export function hashToken(token: string): Promise<string> {
  return sha256Hex(`cloud-session:${token}`);
}

/** A download ticket is valid this long, once. */
export const CLOUD_TICKET_TTL_MS = 60 * 1000;

/** Hash of a download ticket, as stored. */
export function hashTicket(ticket: string): Promise<string> {
  return sha256Hex(`cloud-ticket:${ticket}`);
}

/** Hash of a verification code, bound to its address and to a per-row salt. */
export function hashCode(
  code: string,
  email: string,
  salt: string,
): Promise<string> {
  return sha256Hex(`cloud-code:${salt}:${email}:${code}`);
}

export { timingSafeEqual };

/** Bytes read from the start of a file to check its format. */
export const CLOUD_HEADER_BYTES = 64 * 1024;

/**
 * Drops a UTF-8 character cut in two by reading only the start of a file, so
 * that a long text file is not refused for where the read stopped. Only call
 * it on a PARTIAL read.
 */
export function trimPartialUtf8(bytes: Uint8Array): Uint8Array {
  const from = Math.max(0, bytes.length - 4);
  for (let i = bytes.length - 1; i >= from; i--) {
    const b = bytes[i];
    if (b < 0x80) return bytes; // an ASCII byte ends the text cleanly
    if (b >= 0xc0) {
      const need = b >= 0xf0 ? 4 : b >= 0xe0 ? 3 : 2;
      return bytes.length - i < need ? bytes.subarray(0, i) : bytes;
    }
  }
  return bytes;
}

const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Normalized address, or null when it cannot be an e-mail address. */
export function parseCloudEmail(raw: string): string | null {
  const email = raw.trim().toLowerCase();
  if (email.length === 0 || email.length > 254) return null;
  return EMAIL_SHAPE.test(email) ? email : null;
}

/**
 * Name of a folder or a document as shown: no path, no control character,
 * bounded. Returns '' when nothing usable is left.
 */
export function cleanCloudName(raw: string): string {
  const withoutControls = raw
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[\\/]/g, '')
    // A name never starts with dots: no hidden file, no ".." left over from a path.
    .replace(/^\.+/, '')
    .trim();
  return withoutControls.slice(0, CLOUD_LIMITS.nameMaxLength).trim();
}
