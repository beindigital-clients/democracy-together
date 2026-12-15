// Retention of personal data (RGPD). Each purge reads its duration, in days,
// from one environment variable and is OFF while the variable is not set: a
// deletion cannot be undone, so nothing leaves production until someone has
// chosen the duration (docs/deploiement.md lists the recommended values).

export const DAY_MS = 24 * 60 * 60 * 1000;

/** Rows one purge run may delete before it hands over to a fresh transaction. */
export const PURGE_BATCH = 500;

/**
 * A registration whose event no longer exists cannot be dated from the event:
 * it is deleted this long after the registration itself.
 */
export const ORPHAN_REGISTRATION_DAYS = 365;

/** Duration in days, or `null` (purge off) when unset or not a positive number. */
export function retentionDaysFromEnv(name: string): number | null {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === '') return null;
  const days = Math.round(Number(raw));
  return Number.isFinite(days) && days > 0 ? days : null;
}
