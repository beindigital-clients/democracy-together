'use client';

import { useState, type FormEvent } from 'react';
import { useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { api } from '@convex/_generated/api';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/field';
import { ScrollableRegion } from '@/components/ui/scrollable-region';
import {
  cloudJournalActionLabel,
  cloudJournalActor,
  cloudJournalDetail,
} from '@/lib/cloud/journal-labels';
import { formatMoment } from '@/components/admin/cloud/format';

type Line = FunctionReturnType<typeof api.cloudAdmin.listJournal>[number];

// The server caps `limit` at 500 (`JOURNAL_MAX` in convex/cloudAdmin.ts).
const FIRST_LIMIT = 100;
const STEP = 100;
const MAX_LIMIT = 500;

// Same shape check as the server's `parseCloudEmail`: a half-typed address
// would otherwise be ignored by the server and show the WHOLE journal, which
// reads as "this person did everything".
const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const TARGET_KIND: Record<Line['targetKind'], string> = {
  guest: 'Invité',
  folder: 'Dossier',
  file: 'Document',
};

const TH =
  'py-2 pe-4 text-start font-mono text-[11px] font-normal uppercase tracking-[0.1em] text-muted';

const CAPTION =
  'Journal de traçabilité de l’espace cloud, du plus récent au plus ancien';

export function CloudJournal() {
  const [draft, setDraft] = useState('');
  const [filter, setFilter] = useState<string | null>(null);
  const [filterError, setFilterError] = useState<string | null>(null);
  const [limit, setLimit] = useState(FIRST_LIMIT);

  const result = useQuery(api.cloudAdmin.listJournal, {
    email: filter ?? undefined,
    limit,
  });
  // Keeps the lines on screen while a larger page or another filter loads,
  // so the table does not blink away at every click ("storing information
  // from previous renders", the React-sanctioned pattern).
  const [shown, setShown] = useState<Line[] | undefined>(undefined);
  if (result !== undefined && result !== shown) setShown(result);

  function applyFilter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const address = draft.trim().toLowerCase();
    if (address === '') {
      clearFilter();
      return;
    }
    if (!EMAIL_SHAPE.test(address)) {
      setFilterError('Saisissez une adresse e-mail complète.');
      return;
    }
    setFilterError(null);
    setFilter(address);
    setLimit(FIRST_LIMIT);
  }

  function clearFilter() {
    setDraft('');
    setFilter(null);
    setFilterError(null);
    setLimit(FIRST_LIMIT);
  }

  const lines = shown ?? [];
  const loading = result === undefined;
  // A full page may hide older lines; a short one is the whole journal.
  const canShowMore = !loading && lines.length >= limit && limit < MAX_LIMIT;
  const atCeiling = !loading && lines.length >= MAX_LIMIT;

  let summary: string;
  if (shown === undefined) summary = 'Chargement du journal…';
  else if (loading) summary = 'Mise à jour du journal…';
  else if (lines.length === 0) {
    summary = filter
      ? `Aucune ligne pour ${filter}.`
      : 'Le journal est vide pour l’instant.';
  } else {
    summary = `${lines.length} ${lines.length === 1 ? 'ligne affichée' : 'lignes affichées'}${filter ? ` pour ${filter}` : ''}.`;
  }

  return (
    <section aria-labelledby="cloud-journal-title" className="mt-10">
      <h2 id="cloud-journal-title" className="font-display text-xl">
        Journal de traçabilité
      </h2>
      <p className="mt-2 max-w-[68ch] text-ink-soft">
        Tout ce qui se passe dans l’espace cloud, du plus récent au plus ancien.
        Aucune ligne ne peut être modifiée ni supprimée, et retirer un invité
        garde ses lignes.
      </p>

      <form
        onSubmit={applyFilter}
        noValidate
        className="mt-4 flex flex-wrap items-start gap-3"
      >
        <TextField
          label="Filtrer par adresse e-mail"
          type="email"
          inputMode="email"
          autoComplete="off"
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            setFilterError(null);
          }}
          error={filterError}
          className="min-w-0 flex-1 basis-64"
        />
        <div className="mt-[1.65rem] flex gap-2">
          <Button type="submit" variant="outline">
            Filtrer
          </Button>
          {filter ? (
            <Button type="button" variant="link-muted" onClick={clearFilter}>
              Tout afficher
            </Button>
          ) : null}
        </div>
      </form>

      <p
        role="status"
        aria-live="polite"
        className="mt-4 text-sm text-ink-soft"
      >
        {summary}
      </p>

      {lines.length > 0 ? (
        <ScrollableRegion label={CAPTION} className="mt-3">
          <table className="w-full min-w-[820px] text-sm">
            <caption className="sr-only">{CAPTION}</caption>
            <thead>
              <tr className="border-b border-line">
                <th scope="col" className={TH}>
                  Quand
                </th>
                <th scope="col" className={TH}>
                  Qui
                </th>
                <th scope="col" className={TH}>
                  Action
                </th>
                <th scope="col" className={TH}>
                  Cible
                </th>
                <th scope="col" className={TH}>
                  Détail
                </th>
              </tr>
            </thead>
            <tbody>
              {lines.map((line) => (
                <tr key={line._id} className="border-b border-line align-top">
                  <td className="py-3 pe-4 whitespace-nowrap text-ink-soft">
                    {formatMoment(line.at)}
                  </td>
                  <td className="py-3 pe-4 break-all">
                    {line.actorEmail ? (
                      cloudJournalActor(line)
                    ) : (
                      <Badge variant="outline" size="sm">
                        {cloudJournalActor(line)}
                      </Badge>
                    )}
                  </td>
                  <td className="py-3 pe-4">
                    {cloudJournalActionLabel(line.action)}
                  </td>
                  <td className="py-3 pe-4 break-words">
                    {line.targetLabel ? (
                      <>
                        <span className="break-all">{line.targetLabel}</span>
                        <span className="block text-xs text-muted">
                          {TARGET_KIND[line.targetKind]}
                        </span>
                      </>
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </td>
                  <td className="py-3 break-words text-ink-soft">
                    {cloudJournalDetail(line.action, line.detail) || '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollableRegion>
      ) : null}

      {canShowMore ? (
        <div className="mt-6 flex justify-center">
          <Button
            type="button"
            variant="outline"
            onClick={() => setLimit((n) => Math.min(n + STEP, MAX_LIMIT))}
          >
            Afficher plus
          </Button>
        </div>
      ) : null}

      {atCeiling ? (
        <p className="mt-4 text-sm text-muted">
          Les {MAX_LIMIT} lignes les plus récentes sont affichées. Filtrez par
          adresse pour retrouver une activité plus ancienne.
        </p>
      ) : null}
    </section>
  );
}
