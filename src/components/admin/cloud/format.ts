// Date formats of the cloud space's back office. French only, like the rest
// of the cloud space (client decision): no locale to resolve.

const DAY = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium' });
const MOMENT = new Intl.DateTimeFormat('fr-FR', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

export function formatDay(ms: number): string {
  return DAY.format(ms);
}

export function formatMoment(ms: number): string {
  return MOMENT.format(ms);
}
