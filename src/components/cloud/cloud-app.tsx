'use client';

import { useCallback, useState } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { CloudSignIn } from './cloud-sign-in';
import { CloudSpace } from './cloud-space';
import { useCloudSession, useSessionExpiry } from './use-cloud-session';

const SESSION_ENDED = 'Votre session a pris fin. Connectez-vous de nouveau.';

// The cloud space, from the outside in: no session, the sign-in step; a
// session, the space. A session ends by its own end time, by sign-out, or when
// the server stops recognising the token — in the last two cases the reason is
// shown at the sign-in step when it was not the guest's own choice.
//
// The content is French whatever the page's locale: the cloud space is
// French-only for now.
export function CloudApp() {
  const { session, start, end } = useCloudSession();
  const [notice, setNotice] = useState<string | null>(null);

  const onEnd = useCallback(
    (involuntary = false) => {
      setNotice(involuntary ? SESSION_ENDED : null);
      end();
    },
    [end],
  );
  const onExpire = useCallback(() => onEnd(true), [onEnd]);
  useSessionExpiry(session, onExpire);

  return (
    <div lang="fr">
      {session === undefined ? (
        // Browser storage is not read before the first client render: a
        // placeholder, not a flash of the sign-in form.
        <div aria-busy="true" className="mx-auto max-w-md space-y-3 py-16">
          <Skeleton className="h-9 w-48" />
          <Skeleton className="h-24" />
        </div>
      ) : session === null ? (
        <CloudSignIn
          notice={notice}
          onSignedIn={(next) => {
            setNotice(null);
            start(next);
          }}
        />
      ) : (
        <CloudSpace session={session} onEnd={onEnd} />
      )}
    </div>
  );
}
