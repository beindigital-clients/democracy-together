'use client';

import { useEffect, useRef } from 'react';
import { useQuery } from 'convex/react';
import { api } from '@convex/_generated/api';

// Pre-fills a public form with the signed-in account's name and e-mail
// (QA INT-017): a member registering for an event or writing to the team
// no longer retypes who they are. As on the donation form, this happens ONCE,
// when the account loads, and only into EMPTY fields: what the person typed
// first is kept, and every field stays editable. A visitor without an account
// gets nothing (`users.current` answers null).
export function useAccountPrefill<K extends string>(
  values: Record<K, string>,
  setValue: (name: K, value: string) => void,
  fields: { name?: K; email?: K },
) {
  const me = useQuery(api.users.current);
  const done = useRef(false);
  const accountName = me?.name ?? null;
  const accountEmail = me?.email ?? null;

  useEffect(() => {
    if (done.current || (!accountName && !accountEmail)) return;
    done.current = true;
    if (fields.name && accountName && !values[fields.name]) {
      setValue(fields.name, accountName);
    }
    if (fields.email && accountEmail && !values[fields.email]) {
      setValue(fields.email, accountEmail);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- pre-fill only when the account loads
  }, [accountName, accountEmail, setValue]);
}
