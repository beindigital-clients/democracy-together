'use client';

import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';

// A FAILED AI ANALYSIS, as staff read it (QA 09/12, VIS-017).
//
// The stored error is technical: a code, sometimes followed by the gateway's
// raw answer ("AI_GATEWAY_HTTP_ERROR: 400 {"error":{…"). Printed as is, it
// told a moderator nothing, and on a phone its unbroken JSON left the card up
// to 625 px wide and made the whole page scroll sideways. It now reads as one
// localized sentence, chosen from the code; the raw text stays one click away
// for whoever has to report it, folded, and allowed to wrap anywhere.
//
// The codes are those written by convex/aiModeration.ts (`AI_GATEWAY_*`,
// `DAILY_CAP_REACHED`, `INVALID_PDF`); any other code gets the generic sentence. Each key is
// written in full: the i18n guard rejects keys built at runtime.

type AdminT = ReturnType<typeof useTranslations<'admin'>>;

function sentence(t: AdminT, error: string): string {
  // The code is what comes before the first colon (or the whole string).
  const code = error.split(':', 1)[0].trim();
  switch (code) {
    case 'AI_GATEWAY_NOT_CONFIGURED':
      return t('aiError_notConfigured');
    case 'AI_GATEWAY_TIMEOUT':
    case 'AI_GATEWAY_NETWORK_ERROR':
      return t('aiError_unreachable');
    case 'AI_GATEWAY_HTTP_ERROR':
      return t('aiError_rejected');
    case 'AI_GATEWAY_BAD_RESPONSE':
    case 'AI_GATEWAY_NOT_JSON':
      return t('aiError_unreadable');
    case 'DAILY_CAP_REACHED':
      return t('aiError_dailyCap');
    case 'INVALID_PDF':
      return t('aiError_invalidPdf');
    default:
      return t('aiError_generic');
  }
}

export function AiAnalysisError({
  error,
  className,
}: {
  error: string;
  className?: string;
}) {
  const t = useTranslations('admin');
  return (
    <div className={cn('min-w-0 text-xs text-muted', className)}>
      <p>{sentence(t, error)}</p>
      <details className="mt-1">
        <summary className="cursor-pointer">{t('aiErrorDetail')}</summary>
        <code className="mt-1 block whitespace-pre-wrap wrap-anywhere font-mono text-[11px]">
          {error}
        </code>
      </details>
    </div>
  );
}
