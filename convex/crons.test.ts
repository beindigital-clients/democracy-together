import { describe, it, expect } from 'vitest';
import crons from './crons';

// QA 09/12, INT-014: the F-43 peer review is hidden since KOHOP (D-13), yet
// its daily reminder kept writing to reviewers about a screen they can no
// longer reach. The schedule is off; `peerReview.sendDueReminders` and the
// tables are kept so that the feature can come back.
describe('Scheduled jobs', () => {
  it('no longer schedules the legacy peer review reminders', () => {
    const names = Object.keys(
      (crons as unknown as { crons: Record<string, unknown> }).crons,
    );
    expect(names).toContain('kohop-deadlines');
    expect(names).not.toContain('peer-review-reminders');
  });
});
