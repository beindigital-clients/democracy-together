'use client';

import { useCallback, useRef, useState } from 'react';
import { useMutation } from 'convex/react';
import { api } from '@convex/_generated/api';
import type { Id } from '@convex/_generated/dataModel';
import { isSafeDownloadUrl } from '@/lib/cloud/download-url';
import { useCloud, useCloudRun } from './cloud-context';

const POPUP_BLOCKED =
  'Votre navigateur a bloqué l’ouverture d’une nouvelle fenêtre. Autorisez les fenêtres pour ce site, ou utilisez « Télécharger ».';
const UNSAFE_URL = 'Le lien du document n’est pas utilisable. Réessayez.';

// Opening or downloading a document. `requestDownload` is a MUTATION: opening
// is an event the journal records, then the server hands over a short-lived
// address. Nothing else gives access to a stored file.
//
// The address is a SINGLE-USE ticket. An opened tab can therefore not be
// refreshed: a second load needs a new ticket, so the guest opens it again
// from the list (which also writes a new line in the journal).
export function useDownload() {
  const { token } = useCloud();
  const run = useCloudRun();
  const requestDownload = useMutation(api.cloudFiles.requestDownload);
  const [error, setError] = useState<string | null>(null);
  // One ticket per click: a double click must not ask twice.
  const inFlight = useRef(false);

  const start = useCallback(
    async (
      fileId: Id<'cloudFiles'>,
      kind: 'open' | 'download',
      options: { version?: number } = {},
    ) => {
      if (inFlight.current) return;
      setError(null);

      // A tab opened AFTER the request would be taken for a popup and blocked:
      // the browser only allows it inside the click. So the tab is opened now,
      // empty and cut from this page, and sent to the address when it arrives.
      // When the browser refuses it, nothing is requested: no ticket is spent
      // and no line is written in the journal for a document nobody sees.
      const tab = kind === 'open' ? window.open('', '_blank') : null;
      if (kind === 'open' && !tab) {
        setError(POPUP_BLOCKED);
        return;
      }
      if (tab) tab.opener = null;

      inFlight.current = true;
      try {
        const result = await run(() =>
          requestDownload({
            token,
            fileId,
            kind,
            ...(options.version !== undefined
              ? { version: options.version }
              : {}),
          }),
        );
        if (!result.ok) {
          tab?.close();
          setError(result.message);
          return;
        }
        if (!isSafeDownloadUrl(result.value, window.location.href)) {
          tab?.close();
          setError(UNSAFE_URL);
          return;
        }
        if (tab) {
          tab.location.href = result.value;
          return;
        }
        // The server answers a download with `Content-Disposition:
        // attachment`: the browser saves the file and this page stays where
        // it is, so the anchor has no target and no new tab is needed.
        const link = document.createElement('a');
        link.href = result.value;
        link.rel = 'noopener';
        link.hidden = true;
        document.body.appendChild(link);
        link.click();
        link.remove();
      } finally {
        inFlight.current = false;
      }
    },
    [requestDownload, run, token],
  );

  return { start, error };
}
