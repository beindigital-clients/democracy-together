'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

// FIELD ERRORS FOR THE BACK-OFFICE EDITORS (INT-105, pre-launch QA 09/12).
//
// The editors sent everything to the server and showed its refusal in a
// banner or a toast: "Un texte dépasse la longueur autorisée." without saying
// which one, "Titre invalide." after an empty submission, no field marked
// `aria-invalid`. Each editor now checks what it can before sending, and maps
// the server's refusal codes to the field they concern. The message goes
// under that field (the `error` prop of the field shell, so `aria-invalid`
// and `aria-describedby` come with it), and focus moves to the first invalid
// field, in document order.

export type FieldErrors<K extends string> = Partial<Record<K, string>>;

export function useFieldErrors<K extends string>() {
  const [errors, setErrors] = useState<FieldErrors<K>>({});
  // The editor's form: where the first invalid control is looked for.
  const rootRef = useRef<HTMLFormElement>(null);
  const focusPending = useRef(false);

  // After the render that marks the fields: only then do they carry
  // `aria-invalid`.
  useEffect(() => {
    if (!focusPending.current) return;
    focusPending.current = false;
    rootRef.current
      ?.querySelector<HTMLElement>('[aria-invalid="true"]')
      ?.focus();
  }, [errors]);

  /** Shows these errors (replacing the previous ones); `true` if any. */
  const show = useCallback((next: FieldErrors<K>): boolean => {
    const any = Object.values(next).some(Boolean);
    focusPending.current = any;
    setErrors(next);
    return any;
  }, []);

  /** Clears one field's error, as soon as it is edited again. */
  const clear = useCallback((key: K) => {
    setErrors((current) => {
      if (current[key] === undefined) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
  }, []);

  return { errors, show, clear, rootRef };
}
