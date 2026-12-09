'use client';

import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery } from 'convex/react';
import { LogOut } from 'lucide-react';
import { api } from '@convex/_generated/api';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { isManager, roleLabel } from '@/lib/cloud/labels';
import type { CloudSessionData } from '@/lib/cloud/session-storage';
import { cn } from '@/lib/utils';
import { CloudContext, type CloudContextValue } from './cloud-context';
import { FolderBrowser } from './folder-browser';
import { UploadsProvider } from './uploads-context';
import { TrashView } from './trash-view';

const SECTIONS_LABEL = 'Sections de l’espace cloud';

// The signed-in view. It asks the server who the token belongs to: `null`
// means the session is over (ended, revoked, or the guest was removed from
// the list), and the guest is sent back to the sign-in step. The role shown
// here only decides what is OFFERED; the server enforces it on every call.
export function CloudSpace({
  session,
  onEnd,
}: {
  session: CloudSessionData;
  onEnd: (involuntary?: boolean) => void;
}) {
  const me = useQuery(api.cloudAccess.me, { token: session.token });
  const signOut = useMutation(api.cloudAccess.signOut);
  const [view, setView] = useState<'documents' | 'trash'>('documents');
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    if (me === null) onEnd(true);
  }, [me, onEnd]);

  const context = useMemo<CloudContextValue | null>(
    () =>
      me
        ? {
            token: session.token,
            email: me.email,
            role: me.role,
            end: onEnd,
          }
        : null,
    [me, onEnd, session.token],
  );

  async function onSignOut() {
    setSigningOut(true);
    // The server revokes the token; if it cannot be reached the session still
    // ends here, and the server's own end time closes it.
    await signOut({ token: session.token }).catch((err: unknown) =>
      console.warn('[cloud] server sign-out failed, ending locally', err),
    );
    onEnd(false);
  }

  if (!me || !context) {
    return (
      <div aria-busy="true" className="space-y-3">
        <Skeleton className="h-16" />
        <Skeleton className="h-40" />
      </div>
    );
  }

  const manager = isManager(me.role);

  return (
    <CloudContext.Provider value={context}>
      <UploadsProvider>
        <h1 className="sr-only">Espace cloud</h1>
        <div>
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 rounded-md border border-line bg-surface p-4">
            <div className="min-w-0">
              <p className="text-xs text-muted">Connecté en tant que</p>
              <p className="flex flex-wrap items-center gap-2">
                <span className="break-all font-medium">{me.email}</span>
                <Badge variant="accent" size="label">
                  {roleLabel(me.role)}
                </Badge>
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              onClick={onSignOut}
              disabled={signingOut}
            >
              <LogOut aria-hidden="true" />
              Se déconnecter
            </Button>
          </div>

          {manager ? (
            <nav aria-label={SECTIONS_LABEL} className="mt-6 flex gap-1">
              {(
                [
                  ['documents', 'Documents'],
                  ['trash', 'Corbeille'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={view === id}
                  onClick={() => setView(id)}
                  className={cn(
                    'rounded-sm px-3 py-2 text-sm font-medium',
                    view === id
                      ? 'bg-accent-tint text-accent-text'
                      : 'text-ink-soft hover:bg-surface-2 hover:text-ink',
                  )}
                >
                  {label}
                </button>
              ))}
            </nav>
          ) : null}

          <div className="mt-6">
            {manager && view === 'trash' ? (
              <TrashView onBack={() => setView('documents')} />
            ) : (
              <FolderBrowser />
            )}
          </div>
        </div>
      </UploadsProvider>
    </CloudContext.Provider>
  );
}
