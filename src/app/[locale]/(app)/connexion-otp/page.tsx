'use client';

import { useState, type FormEvent } from 'react';
import { useMutation } from 'convex/react';
import { useAuthActions } from '@convex-dev/auth/react';
import { useLocale, useTranslations } from 'next-intl';
import { api } from '@convex/_generated/api';
import { Link } from '@/i18n/navigation';
import { resolveLocale } from '@/i18n/locale';
import {
  useKeepNextParam,
  useRedirectAfterAuth,
} from '@/components/auth/redirect-after-auth';
import { AuthCard, SubmitButton } from '@/components/auth/form';
import { FormError, TextField, useFormFields } from '@/components/ui/field';
import { OtpField } from '@/components/auth/otp-field';
import { isSendLimited, isTooManyAttempts } from '@/lib/auth-errors';
import { isAccountSuspended } from '@/lib/account-errors';
import { isEmail } from '@/lib/validation';
import { normalizeEmail } from '@convex/lib/onboarding';
import { Button } from '@/components/ui/button';

export default function OtpSignInPage() {
  const t = useTranslations('auth');
  const tNav = useTranslations('nav');
  const tAccounts = useTranslations('accounts');
  const locale = resolveLocale(useLocale());
  const { signIn } = useAuthActions();
  const requestNotice = useMutation(api.accountNotices.requestNotice);
  const redirectAfterAuth = useRedirectAfterAuth();
  const signInHref = useKeepNextParam('/connexion');
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  // The address survives moving to the code step — and a failed send:
  // retyping it after a server refusal was the first thing to avoid.
  const { values, field, setValue, validate } = useFormFields({
    email: '',
    code: '',
  });
  // Sent as accounts store it (lowercase): an address typed with a capital
  // letter found no account, and the code never came.
  const email = normalizeEmail(values.email);

  // What this screen must not say — whether an account exists — goes by
  // e-mail to the address itself: the server decides, and answers nothing
  // (convex/accountNotices.ts). A failure here changes nothing on screen:
  // it is only logged (without the address) so that it can be noticed.
  function askForNotice() {
    requestNotice({ email, purpose: 'signin', locale }).catch((err: unknown) =>
      console.warn('[connexion-otp] account notice not requested', err),
    );
  }

  async function onEmail(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    if (!validate({ email: (v) => (isEmail(v) ? null : t('errEmail')) })) {
      return;
    }
    setPending(true);
    try {
      await signIn('otp-signin', { email });
      // The server answers an unknown address like a known one (QA SEC-001,
      // convex/auth.ts): success no longer means "there is an account", so
      // the notice is asked for here too. For an address with an account
      // the server sends nothing.
      askForNotice();
      setStep('code');
    } catch (err) {
      if (isSendLimited(err)) {
        setError(t('errorSendLimit'));
      } else {
        // ANTI-ENUMERATION. An unknown address made the server throw
        // (`NO_SELF_SIGNUP`) and the screen said "an error occurred"
        // where a known address moved on to the code step: the screen thus
        // revealed who has an account (measured on 27/09). We move to the code
        // step in both cases; the subtitle says "if an account exists", and
        // an address without one is told so by e-mail. Kept for any other
        // failure (network, a server not yet carrying the fix).
        askForNotice();
        setStep('code');
      }
    } finally {
      setPending(false);
    }
  }

  // CODE RESEND, from the code step (auth A-5). Without this button,
  // a user who received nothing reloaded the page and retyped their
  // address. Same anti-enumeration rule as `onEmail`: an unknown address
  // gets the same "if an account exists"; only the send cap
  // (`RATE_LIMITED`, convex/otp.ts) has its own message — it used to say
  // "try again" where one has to wait (A-4).
  async function onResend() {
    setError(null);
    setNotice(null);
    setPending(true);
    try {
      await signIn('otp-signin', { email });
      askForNotice();
      setNotice(t('resendDone'));
    } catch (err) {
      if (isSendLimited(err)) {
        setError(t('errorSendLimit'));
      } else {
        askForNotice();
        setNotice(t('resendDone'));
      }
    } finally {
      setPending(false);
    }
  }

  // Back to the address step (QA INT-011): a mistyped address could only be
  // fixed by reloading the page. The address stays filled in; the code typed
  // for it no longer means anything.
  function onChangeEmail() {
    setError(null);
    setNotice(null);
    setValue('code', '');
    setStep('email');
  }

  async function onCode(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!validate({ code: (v) => (v.length === 6 ? null : t('errCode')) })) {
      return;
    }
    setPending(true);
    try {
      await signIn('otp-signin', { email, code: values.code });
      redirectAfterAuth();
    } catch (err) {
      // Suspended account: refused AFTER the code is verified, so nothing is
      // revealed to someone who does not own it (convex/lib/signIn.ts).
      if (isAccountSuspended(err)) {
        setError(tAccounts('suspendedSignIn'));
      } else if (isTooManyAttempts(err)) {
        setError(t('errorTooManyAttempts'));
      } else {
        // A wrong or expired code is the CODE field's error (QA INT-011):
        // marked invalid, described by the message, and focused again.
        validate({ code: () => t('errorCode') });
      }
      setPending(false);
    }
  }

  if (step === 'code') {
    return (
      <AuthCard
        title={t('otpVerifyTitle')}
        subtitle={t('otpVerifySubtitle', { email })}
      >
        <form onSubmit={onCode} noValidate className="space-y-5">
          <OtpField {...field('code')} />
          {notice ? (
            <p role="status" className="text-sm text-ink-soft">
              {notice}
            </p>
          ) : null}
          <FormError>{error}</FormError>
          <SubmitButton pending={pending}>{t('otpVerifyCta')}</SubmitButton>
        </form>
        <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2">
          <Button
            type="button"
            variant="link"
            size="inline"
            onClick={onResend}
            disabled={pending}
          >
            {t('resendCode')}
          </Button>
          <Button
            type="button"
            variant="link"
            size="inline"
            onClick={onChangeEmail}
            disabled={pending}
          >
            {t('changeEmail')}
          </Button>
        </div>
        <p className="mt-6 text-sm text-ink-soft">{t('codeHelp')}</p>
        <p className="mt-3 text-sm text-ink-soft">
          {t('noAccount')}{' '}
          <Link
            href="/adhesion"
            className="text-accent-text underline underline-offset-2"
          >
            {tNav('join')}
          </Link>
        </p>
      </AuthCard>
    );
  }

  return (
    <AuthCard title={t('otpTitle')} subtitle={t('otpSubtitle')}>
      <form onSubmit={onEmail} noValidate className="space-y-4">
        <TextField
          label={t('email')}
          type="email"
          autoComplete="email"
          required
          {...field('email')}
        />
        <FormError>{error}</FormError>
        <SubmitButton pending={pending}>{t('otpCta')}</SubmitButton>
      </form>
      <Link
        href={signInHref}
        className="mt-6 block text-sm text-accent-text hover:underline"
      >
        {t('backToSignIn')}
      </Link>
      <p className="mt-3 text-sm text-ink-soft">
        {t('noAccount')}{' '}
        <Link
          href="/adhesion"
          className="text-accent-text underline underline-offset-2"
        >
          {tNav('join')}
        </Link>
      </p>
    </AuthCard>
  );
}
