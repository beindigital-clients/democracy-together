'use client';

import { useState } from 'react';
import { useQuery } from 'convex/react';
import { useTranslations } from 'next-intl';
import { api } from '@convex/_generated/api';
import { callWindowState } from '@convex/lib/programmes';
import { Link } from '@/i18n/navigation';
import { CallWindowLine } from '@/components/projects/calls-list';
import { vocabulary } from '@/i18n/vocabulary';
import { isMember } from '@/lib/roles';
import { Button } from '@/components/ui/button';
import {
  CARD,
  StatusPill,
  statusTone,
  useDateFormat,
} from '@/components/programmes/shared';

// "Mes candidatures" to calls (F-60), calls open right now, and published
// calls not open yet (with their opening date), so a member sees a call as soon
// as it is announced.
export function MyCallApplications() {
  const t = useTranslations('projects');
  const fmt = useDateFormat();
  const mine = useQuery(api.projectCalls.myCallApplications);
  const calls = useQuery(api.projectCalls.listPublicCalls);
  const me = useQuery(api.users.current);
  const [now] = useState(() => Date.now());
  if (mine === undefined || calls === undefined || me === undefined)
    return <p className="mt-6 text-ink-soft">{t('loading')}</p>;
  // Applying is for members (INT-018): a visitor-rank account ("friend") was
  // offered "Candidater", and only read the reason on the page it led to.
  const canApply = isMember(me?.role);
  const open = calls.filter(
    (c) =>
      callWindowState(c, now) === 'open' &&
      !mine.some((a) => a.callId === c._id),
  );
  const upcoming = calls.filter((c) => callWindowState(c, now) === 'upcoming');
  return (
    <div className="mt-8 space-y-10">
      <section aria-labelledby="my-apps-h">
        <h2 id="my-apps-h" className="font-display text-2xl">
          {t('myApplicationsTitle')}
        </h2>
        {mine.length === 0 ? (
          <p className="mt-3 text-ink-soft">{t('myApplicationsEmpty')}</p>
        ) : (
          <ul className="mt-4 space-y-3">
            {mine.map((a) => (
              <li key={a._id} className={CARD}>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="min-w-0 wrap-anywhere font-medium text-ink">
                    {a.title}
                  </h3>
                  <StatusPill tone={statusTone(a.status)}>
                    {vocabulary(t, 'appStatus_', a.status)}
                  </StatusPill>
                </div>
                <p className="mt-1 wrap-anywhere text-[13px] text-ink-soft">
                  {a.callTitle}
                  {a.submittedAt
                    ? ` · ${t('submittedOn', { date: fmt(a.submittedAt) })}`
                    : ''}
                </p>
                {a.decisionNote ? (
                  <p className="mt-2 wrap-anywhere text-[14px] text-ink">
                    {t('decisionNote')} {a.decisionNote}
                  </p>
                ) : null}
                <Link
                  href={`/espace-membre/projets/${a.callSlug}`}
                  className="mt-2 inline-flex min-h-11 items-center text-sm font-medium text-accent-text hover:underline"
                >
                  {a.status === 'draft'
                    ? t('continueDraft')
                    : t('openApplication')}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section aria-labelledby="open-calls-h">
        <h2 id="open-calls-h" className="font-display text-2xl">
          {t('callsOpen')}
        </h2>
        {open.length === 0 ? (
          <p className="mt-3 text-ink-soft">{t('callsOpenEmpty')}</p>
        ) : (
          <>
            {canApply ? null : (
              <div className={`${CARD} mt-4`}>
                <p className="text-[14px] text-ink-soft">{t('gateBody')}</p>
                <Button asChild className="mt-3 min-h-11">
                  <Link href="/adhesion">{t('gateJoin')}</Link>
                </Button>
              </div>
            )}
            <ul className="mt-4 space-y-2">
              {open.map((c) => (
                <li key={c._id}>
                  {canApply ? (
                    <Link
                      href={`/espace-membre/projets/${c.slug}`}
                      className="inline-flex min-h-11 items-center wrap-anywhere font-medium text-accent-text hover:underline"
                    >
                      {t('applyTo', { title: c.title })}
                    </Link>
                  ) : (
                    // The call stays readable, on its public page.
                    <Link
                      href={`/appels-a-projets/${c.slug}`}
                      className="inline-flex min-h-11 items-center wrap-anywhere font-medium text-accent-text hover:underline"
                    >
                      {c.title}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
      {upcoming.length ? (
        <section aria-labelledby="upcoming-calls-h">
          <h2 id="upcoming-calls-h" className="font-display text-2xl">
            {t('callsUpcoming')}
          </h2>
          <ul className="mt-4 space-y-3">
            {upcoming.map((c) => (
              <li key={c._id}>
                <Link
                  href={`/appels-a-projets/${c.slug}`}
                  className="inline-flex min-h-11 items-center wrap-anywhere font-medium text-accent-text hover:underline"
                >
                  {c.title}
                </Link>
                <CallWindowLine call={c} now={now} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
