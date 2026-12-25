import { permanentRedirect } from '@/i18n/navigation';

// ISR (cost incident, Dec 2026): served by the CDN, regenerated at most every 86400 s.
// Editorial copy: it changes with a deployment or a rare edit, so one refresh a day is plenty.
export const revalidate = 86400;

// "Analyses" is the historical nav entry to the library (F-32).
// We redirect the old URL to preserve existing links. PERMANENT (308, QA
// INT-016): the library has replaced this address for good, and a
// temporary redirect told search engines to keep the old one indexed.
// Internal links point straight at /bibliotheque.
export default async function AnalysesPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  permanentRedirect({ href: '/bibliotheque', locale });
}
