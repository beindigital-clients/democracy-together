'use client';

import { useState, type FormEvent } from 'react';
import { useAction } from 'convex/react';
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

// Event reminder (F-55) — client island, on the detail page of an UPCOMING
// event. The visitor (without an account) leaves their e-mail; a daily cron
// will send the reminder a few days before. The reminder date is the
// event's, READ SERVER-SIDE from the table (pentest M-5): this form no
// longer sends it. Idempotent server-side (asking again = success without
// duplicate). Labels from the `reminder` i18n namespace.
//
// Validated HERE (`noValidate`): the browser's bubble spoke the browser's
// language and marked no field (QA INT-008). The message sits under the
// field, which is marked invalid and receives focus.
export function ReminderForm({ eventSlug }: { eventSlug: string }) {
  const t = useTranslations('reminder');
  const locale = useLocale();
  const requestReminder = useAction(api.eventReminders.requestReminder);
  const executeRecaptcha = useRecaptcha();
  const [status, setStatus] = useState<'idle' | 'pending' | 'success'>('idle');
  const [error, setError] = useState<string | null>(null);
  const { values, field, validate, setValue } = useFormFields({ email: '' });
  // Signed in: the account's address is filled in (QA INT-017).
  useAccountPrefill(values, setValue, { email: 'email' });

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    if (
      !validate({
        email: (v) => (isEmail(v.trim()) ? null : t('errorInvalid')),
      })
    ) {
      return;
    }
    const email = values.email.trim();
    setStatus('pending');
    try {
      const captchaToken = await executeRecaptcha('event_reminder');
      await requestReminder({
        eventSlug,
        email,
        locale: resolveLocale(locale),
        captchaToken,
      });
      setStatus('success');
    } catch (err) {
      setError(
        isCaptchaFailed(err)
          ? t('captchaFailed')
          : isRateLimited(err)
            ? t('rateLimited')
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
      <p className="text-[13px] leading-relaxed text-ink-soft">{t('intro')}</p>
      <TextField
        label={t('email')}
        labelHidden
        id="rem-email"
        type="email"
        autoComplete="email"
        placeholder={t('email')}
        required
        {...field('email')}
      />
      <FormError>{error}</FormError>
      <Button type="submit" disabled={status === 'pending'} className="w-full">
        {t('submit')}
      </Button>
      <p className="text-[11px] leading-relaxed text-muted">{t('privacy')}</p>
    </form>
  );
}
