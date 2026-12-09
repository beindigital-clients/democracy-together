'use client';

import { useState, type FormEvent } from 'react';
import { useAction } from 'convex/react';
import { ConvexError } from 'convex/values';
import { useLocale, useTranslations } from 'next-intl';
import { resolveLocale } from '@/i18n/locale';
import { api } from '@convex/_generated/api';
import { Button } from '@/components/ui/button';
import { FormError, TextField, useFormFields } from '@/components/ui/field';
import { useRecaptcha } from '@/lib/recaptcha';
import { isEmail } from '@/lib/validation';
import { isCaptchaFailed, isRateLimited } from '@/lib/errors';
import { StatusMessage } from '@/components/a11y/status-message';
import { useAccountPrefill } from '@/hooks/use-account-prefill';

// Event registration form (F-53) — client island, on the detail page.
// Idempotent server-side (re-registering = success without duplicate). The
// labels come from the `eventRegister` i18n namespace; the event title
// is passed as a prop to personalize the intro.
//
// Validated HERE (`noValidate`), like the contact and donation forms: the
// browser's bubble spoke the browser's language ("Please fill out this
// field." on a French page), vanished after a second and marked no field
// (QA INT-008). Each message now sits under its field, which is marked
// invalid; the first faulty field receives focus.
export function EventRegisterForm({
  eventSlug,
  eventTitle,
}: {
  eventSlug: string;
  eventTitle: string;
}) {
  const t = useTranslations('eventRegister');
  const locale = useLocale();
  const register = useAction(api.events.registerForEvent);
  const executeRecaptcha = useRecaptcha();
  const [status, setStatus] = useState<'idle' | 'pending' | 'success'>('idle');
  const [error, setError] = useState<string | null>(null);
  // The values live in state, not in the DOM: a server refusal (rate limit,
  // reCAPTCHA) leaves what was typed intact.
  const { values, field, validate, setValue } = useFormFields({
    name: '',
    email: '',
    organization: '',
  });
  // Signed in: the account's name and address are filled in (QA INT-017).
  useAccountPrefill(values, setValue, { name: 'name', email: 'email' });

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    if (
      !validate({
        name: (v) => (v.trim().length < 2 ? t('errorName') : null),
        email: (v) => (isEmail(v.trim()) ? null : t('errorInvalid')),
      })
    ) {
      return;
    }
    const name = values.name.trim();
    const email = values.email.trim();
    const organization = values.organization.trim();
    setStatus('pending');
    try {
      const captchaToken = await executeRecaptcha('event_register');
      await register({
        eventSlug,
        name,
        email,
        organization: organization || undefined,
        locale: resolveLocale(locale),
        captchaToken,
      });
      setStatus('success');
    } catch (err) {
      // Past or unknown event: the server now refuses (A-03) and says
      // so — the detail page no longer renders this form, but a page left
      // open while the event went by can still submit it.
      const closed = err instanceof ConvexError && err.data === 'EVENT_CLOSED';
      // Capacity reached between displaying the detail page and submitting.
      const full = err instanceof ConvexError && err.data === 'EVENT_FULL';
      setError(
        isCaptchaFailed(err)
          ? t('captchaFailed')
          : isRateLimited(err)
            ? t('rateLimited')
            : closed
              ? t('closed')
              : full
                ? t('full')
                : t('errorGeneric'),
      );
      setStatus('idle');
    }
  }

  if (status === 'success') {
    return (
      <StatusMessage className="rounded-md border border-accent-edge bg-accent-tint p-4">
        <p className="text-sm font-medium text-ink">{t('success')}</p>
      </StatusMessage>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-3">
      <p className="text-[13px] leading-relaxed text-ink-soft">
        {t('intro', { event: eventTitle })}
      </p>
      <TextField
        label={t('name')}
        labelHidden
        id="ev-name"
        autoComplete="name"
        placeholder={t('name')}
        required
        {...field('name')}
      />
      <TextField
        label={t('email')}
        labelHidden
        id="ev-email"
        type="email"
        autoComplete="email"
        placeholder={t('email')}
        required
        {...field('email')}
      />
      <TextField
        label={t('organization')}
        labelHidden
        id="ev-org"
        autoComplete="organization"
        placeholder={t('organizationOptional')}
        {...field('organization')}
      />
      <FormError>{error}</FormError>
      <Button type="submit" disabled={status === 'pending'} className="w-full">
        {t('submit')}
      </Button>
      <p className="text-[11px] leading-relaxed text-muted">{t('privacy')}</p>
    </form>
  );
}
