'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useAction, useMutation } from 'convex/react';
import { api } from '@convex/_generated/api';
import { parseCloudEmail } from '@convex/lib/cloud';
import { AuthCard, SubmitButton } from '@/components/auth/form';
import { Button } from '@/components/ui/button';
import { Field, FormError, TextField } from '@/components/ui/field';
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSlot,
} from '@/components/ui/input-otp';
import { cloudErrorCode, messageForCode } from '@/lib/cloud/errors';
import type { CloudSessionData } from '@/lib/cloud/session-storage';

// SIGN-IN OF THE CLOUD SPACE: an e-mail address, then the six-digit code sent
// to it. No account, no password.
//
// What this screen never says is whether an address is on the guest list: the
// server answers "ok" for every well-formed address, and the sentence shown
// after it is conditional ("if this address is on the list…"). A wrong code
// has one sentence whatever the cause (wrong, expired, burnt, unknown guest).
const CODE_LENGTH = 6;

export function CloudSignIn({
  notice,
  onSignedIn,
}: {
  /** Why the guest is back here (session ended), when it was not their choice. */
  notice: string | null;
  onSignedIn: (session: CloudSessionData) => void;
}) {
  const requestCode = useMutation(api.cloudAccess.requestCode);
  const verifyCode = useAction(api.cloudAccess.verifyCode);
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [shownNotice, setShownNotice] = useState<string | null>(null);
  useEffect(() => setShownNotice(notice), [notice]);

  // The address as the server reads it (trimmed, lower case).
  const address = parseCloudEmail(email);

  async function send(): Promise<boolean> {
    if (!address) {
      setEmailError(messageForCode('INVALID_EMAIL'));
      return false;
    }
    setEmailError(null);
    setError(null);
    setPending(true);
    try {
      await requestCode({ email: address });
      return true;
    } catch (err) {
      const message = messageForCode(cloudErrorCode(err));
      if (step === 'email') setEmailError(message);
      else setError(message);
      return false;
    } finally {
      setPending(false);
    }
  }

  async function onEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setInfo(null);
    if (await send()) {
      setCode('');
      setStep('code');
    }
  }

  async function onResend() {
    if (pending) return;
    setInfo(null);
    if (await send()) {
      setCode('');
      setInfo(
        'Un nouveau code vient d’être demandé. Il remplace le précédent.',
      );
    }
  }

  async function onCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !address) return;
    setInfo(null);
    if (code.length !== CODE_LENGTH) {
      setError(`Saisissez les ${CODE_LENGTH} chiffres du code.`);
      return;
    }
    setError(null);
    setPending(true);
    const submitted = code;
    try {
      const session = await verifyCode({ email: address, code: submitted });
      onSignedIn({ token: session.token, expiresAt: session.expiresAt });
    } catch (err) {
      setError(messageForCode(cloudErrorCode(err)));
      // Clear the field only if it still holds the code that was refused: a
      // guest who already typed the next one must not lose it to a late reply.
      setCode((current) => (current === submitted ? '' : current));
      setPending(false);
    }
  }

  if (step === 'code') {
    return (
      <AuthCard
        title="Saisissez votre code"
        subtitle={`Si l’adresse ${address ?? email} figure sur la liste des invités, un code à ${CODE_LENGTH} chiffres vient de lui être envoyé. Il est valable 15 minutes.`}
      >
        <form onSubmit={onCode} noValidate className="space-y-5">
          <Field label="Code de vérification" error={null}>
            {(control) => (
              <InputOTP
                {...control}
                name="code"
                maxLength={CODE_LENGTH}
                value={code}
                onChange={setCode}
                autoComplete="one-time-code"
                autoFocus
              >
                <InputOTPGroup>
                  {Array.from({ length: CODE_LENGTH }, (_, i) => (
                    <InputOTPSlot key={i} index={i} className="h-12 w-11" />
                  ))}
                </InputOTPGroup>
              </InputOTP>
            )}
          </Field>
          {info ? (
            <p role="status" className="text-sm text-ink-soft">
              {info}
            </p>
          ) : null}
          <FormError>{error}</FormError>
          <SubmitButton pending={pending}>Valider le code</SubmitButton>
        </form>
        <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2">
          <Button
            type="button"
            variant="link"
            size="inline"
            onClick={onResend}
            disabled={pending}
          >
            Recevoir un nouveau code
          </Button>
          <Button
            type="button"
            variant="link-muted"
            size="inline"
            onClick={() => {
              setStep('email');
              setError(null);
              setInfo(null);
              setCode('');
            }}
            disabled={pending}
          >
            Changer d’adresse
          </Button>
        </div>
        <p className="mt-6 text-sm text-ink-soft">
          Rien reçu au bout de quelques minutes ? Regardez dans vos courriers
          indésirables, puis demandez un nouveau code.
        </p>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title="Espace cloud"
      subtitle="Documents partagés de Democracy Together. L’accès est réservé aux personnes invitées : saisissez votre adresse e-mail pour recevoir un code de connexion."
    >
      {/* The live region is always in the page and filled once mounted:
          a region inserted together with its text is often not announced. */}
      <p
        role="status"
        className={
          shownNotice
            ? 'mb-5 rounded-sm border border-line bg-surface-2 px-3 py-2 text-sm text-ink-soft'
            : undefined
        }
      >
        {shownNotice}
      </p>
      <form onSubmit={onEmail} noValidate className="space-y-4">
        <TextField
          label="Adresse e-mail"
          type="email"
          name="email"
          autoComplete="email"
          inputMode="email"
          required
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
            setEmailError(null);
          }}
          error={emailError}
        />
        <SubmitButton pending={pending}>Recevoir un code</SubmitButton>
      </form>
      <p className="mt-6 text-sm text-ink-soft">
        Pas d’identifiant ni de mot de passe : le code, valable 15 minutes,
        suffit.
      </p>
    </AuthCard>
  );
}
