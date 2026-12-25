import { cronJobs } from 'convex/server';
import { internal } from './_generated/api';

// Backend scheduled tasks. NB: we use `crons.cron` (and not the
// `crons.daily` helper) in line with the project's Convex guidelines — the expression
// below is equivalent to "every day at 07:00 UTC".
const crons = cronJobs();

// F-55 — Event reminders: every day at 07:00 UTC, sends the reminders
// whose date is approaching (≤ 2 days). sendEmail is a NO-OP without a provider key.
crons.cron(
  'event-reminders',
  '0 7 * * *',
  internal.eventReminders.sendDueReminders,
  {},
);

// F-28 — Monthly donations without automatic debit (provider without
// subscriptions; Stripe debits by itself): every day at 08:10 UTC, sends the payment
// link for installments that have come due. Offset minute: tasks on the exact hour
// jostle each other at the host.
crons.cron(
  'payments-recurring-reminders',
  '10 8 * * *',
  internal.payments.recurring.sendDueReminders,
  {},
);
// Distribution workstream (F-18 / F-66).
// Double opt-in: never-confirmed sign-ups are deleted when
// their link expires (minimization). Every hour, at minute 17.
crons.cron(
  'newsletter-purge-pending',
  '17 * * * *',
  internal.newsletter.purgeExpiredPending,
  {},
);
// KOHOP: a photograph no version names any more (an upload never put in the
// text, a replaced cover) is deleted once it is a day old
// (convex/kohopImages.ts `purgeOrphans`). Every day at 03:41 UTC.
crons.cron(
  'kohop-purge-orphan-images',
  '41 3 * * *',
  internal.kohopImages.purgeOrphans,
  {},
);
// Cercle des Amis: a CV uploaded but never attached to a request is deleted
// after a day (convex/cercle.ts `purgeUnclaimedUploads`). Every hour, minute 29.
crons.cron(
  'cercle-purge-unclaimed-uploads',
  '29 * * * *',
  internal.cercle.purgeUnclaimedUploads,
  {},
);
// Cercle des Amis mailing list: an imported contact who never confirmed is
// deleted when its 30-day deadline passes. Every hour, minute 41.
crons.cron(
  'cercle-purge-pending-contacts',
  '41 * * * *',
  internal.cercleMailing.purgeExpiredPending,
  {},
);
// Cloud space: expired verification codes and ended sessions are deleted
// (convex/cloudMaintenance.ts). The journal is never purged. Every hour,
// minute 53.
crons.cron(
  'cloud-purge-expired',
  '53 * * * *',
  internal.cloudMaintenance.purgeExpired,
  {},
);
// Sign-in code send counters (`otpSend:<address>`) past their one-hour
// window are deleted: one row per address ever seen would otherwise stay
// forever (convex/otp.ts). Every hour, minute 47.
crons.cron(
  'otp-send-counters-purge',
  '47 * * * *',
  internal.otp.purgeExpiredSendCounters,
  {},
);
// Audience measurement: raw events become per-day counters
// and are deleted — none lives more than a few minutes.
crons.interval(
  'audience-aggregate',
  { minutes: 5 },
  internal.audience.aggregate,
  {},
);
// Bounded retention of aggregates (AUDIENCE_RETENTION_DAYS, 13 months by default).
crons.cron('audience-purge', '43 3 * * *', internal.audience.purge, {});
// RGPD retention: contact messages, event registrations and anti-abuse
// counters, each OFF until its duration variable is set (convex/retention.ts).
// Every day, from 03:50 UTC.
crons.cron(
  'retention-contact-messages',
  '50 3 * * *',
  internal.retention.purgeContactMessages,
  {},
);
crons.cron(
  'retention-event-registrations',
  '52 3 * * *',
  internal.retention.purgeEventRegistrations,
  {},
);
crons.cron(
  'retention-rate-limits',
  '54 3 * * *',
  internal.retention.purgeRateLimits,
  {},
);
// F-59 — Mentoring: every day at 06:30 UTC, alerts the coordinator about
// active pairs with no session logged for four weeks
// (INACTIVITY_WEEKS, convex/lib/programmes.ts). One alert per period
// of inactivity, not one per night.
crons.cron(
  'mentoring-inactivity',
  '30 6 * * *',
  internal.mentoring.checkInactivity,
  {},
);
// F-43 reviewer reminders ('peer-review-reminders', daily at 06:13 UTC,
// `internal.peerReview.sendDueReminders`) are OFF since the old peer review
// left the interface (D-13, QA INT-014): they pointed reviewers to screens
// that now redirect to KOHOP. The function is kept; schedule it again here
// together with `LEGACY_PEER_REVIEW_UI` in src/lib/legacy-review.ts.

// KOHOP — reviewers' deadlines: reminders, then expiry and replacement by the
// substitute. Every hour, at minute 23.
crons.cron('kohop-deadlines', '23 * * * *', internal.kohopDeadlines.run, {});

// KOHOP — external reviewers' invitations that were declined, expired or
// rejected are deleted after six months. Every day at 03:41 UTC.
crons.cron(
  'kohop-external-purge',
  '41 3 * * *',
  internal.kohopExternal.purge,
  {},
);

// KOHOP — the originality index: a few documents of each source table per
// pass, the sweep of what left the corpus, the embeddings still pending, and
// the checks of contributions deposited before they existed. Hourly: every pass
// re-reads and re-hashes each source, and nothing waits on it (a deposit is
// indexed at once by `indexSource`, a check calls `catchUp` first).
crons.cron('kohop-index', '47 * * * *', internal.kohopIndex.cycle, {});

export default crons;
