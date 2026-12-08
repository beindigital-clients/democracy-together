'use client';

import { useSyncExternalStore } from 'react';
import { Copy } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/field';
import { useActionFeedback } from '@/components/admin/action-feedback';

// THE LINK TO SHARE. One address for every guest; what lets a person in is
// being on the guest list, never the link itself (GLOSSARY.md).

const NO_SUBSCRIPTION = () => () => {};

// The origin is only known in the browser. `useSyncExternalStore` gives the
// server render and the first client render the same empty value, then the
// real origin, without a mismatch.
function useOrigin(): string {
  return useSyncExternalStore(
    NO_SUBSCRIPTION,
    () => window.location.origin,
    () => '',
  );
}

export function CloudShareLink() {
  const origin = useOrigin();
  const notify = useActionFeedback();
  const link = origin ? `${origin}/fr/cloud` : '';

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      notify('Lien copié.');
    } catch {
      // No clipboard access (insecure context, refused permission): the link
      // stays selectable in the field above.
      notify(
        'Copie impossible. Sélectionnez le lien dans le champ, puis copiez-le.',
        'error',
      );
    }
  }

  return (
    <section aria-labelledby="cloud-share-title" className="mt-8">
      <h2 id="cloud-share-title" className="font-display text-xl">
        Lien à partager
      </h2>
      <p className="mt-2 max-w-[68ch] text-ink-soft">
        Seules les adresses de la liste peuvent entrer : chaque invité reçoit un
        code par e-mail pour ouvrir l’espace.
      </p>
      <div className="mt-4 flex flex-wrap items-end gap-3">
        <TextField
          label="Adresse de l’espace cloud"
          value={link}
          readOnly
          dir="ltr"
          className="min-w-0 flex-1 basis-72"
          controlClassName="font-mono text-sm"
          onFocus={(e) => e.currentTarget.select()}
        />
        <Button type="button" variant="outline" disabled={!link} onClick={copy}>
          <Copy aria-hidden="true" />
          Copier le lien
        </Button>
      </div>
    </section>
  );
}
