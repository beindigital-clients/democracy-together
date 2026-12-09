// @vitest-environment happy-dom
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import fr from '@/messages/fr.json';
import en from '@/messages/en.json';
import { AiAnalysisError } from '@/components/admin/ai-analysis-error';

afterEach(cleanup);

// QA 09/12, VIS-017: on /admin/moderation-ia, every failed analysis printed
// the gateway's raw answer ("AI_GATEWAY_HTTP_ERROR: 400 {"error":{…") with no
// break opportunity: the text left its card up to 625 px and the whole page
// scrolled sideways on a 390 px phone. A failure now reads as one sentence;
// the raw detail stays available, folded, and wraps anywhere.

const RAW =
  'AI_GATEWAY_HTTP_ERROR: 400 {"error":{"message":"messages.0.content.1.pdf.source.base64.data: The PDF specified was not valid."}}';

function show(error: string, locale: 'fr' | 'en' = 'fr') {
  return render(
    <NextIntlClientProvider
      locale={locale}
      messages={locale === 'fr' ? fr : en}
    >
      <AiAnalysisError error={error} />
    </NextIntlClientProvider>,
  );
}

describe('Modération IA — erreur d’analyse lisible (VIS-017)', () => {
  it('résume un refus du service en une phrase, sans le JSON brut visible', () => {
    const { container } = show(RAW);
    expect(
      screen.getByText('Le service d’IA a refusé la demande.', {
        exact: false,
      }),
    ).toBeTruthy();
    // The raw detail lives in a CLOSED disclosure, not in the sentence.
    const details = container.querySelector('details');
    expect(details).not.toBeNull();
    expect(details!.open).toBe(false);
    expect(details!.querySelector('summary')?.textContent).toBe(
      'Détail technique',
    );
    expect(details!.textContent).toContain(RAW);
  });

  it('le détail brut se coupe n’importe où : il ne peut plus élargir la page', () => {
    const { container } = show(RAW);
    const raw = container.querySelector('details code');
    expect(raw).not.toBeNull();
    expect(raw!.className).toContain('wrap-anywhere');
    expect(raw!.className).toContain('whitespace-pre-wrap');
  });

  it('chaque code connu a sa phrase, un code inconnu une phrase générique', () => {
    const cases: Array<[string, string]> = [
      [
        'AI_GATEWAY_NOT_CONFIGURED',
        'L’analyse automatique n’est pas configurée.',
      ],
      ['AI_GATEWAY_TIMEOUT', 'Le service d’IA n’a pas répondu.'],
      [
        'AI_GATEWAY_NETWORK_ERROR: fetch failed',
        'Le service d’IA n’a pas répondu.',
      ],
      [
        'AI_GATEWAY_NOT_JSON',
        'Le service d’IA a renvoyé une réponse illisible.',
      ],
      [
        'AI_GATEWAY_BAD_RESPONSE',
        'Le service d’IA a renvoyé une réponse illisible.',
      ],
      ['DAILY_CAP_REACHED', 'Le plafond quotidien d’analyses est atteint.'],
      [
        'INVALID_PDF',
        'Le PDF déposé est incomplet ou endommagé : il n’a pas été envoyé à l’analyse.',
      ],
      ['SOMETHING_ELSE', 'L’analyse automatique a échoué.'],
    ];
    for (const [code, sentence] of cases) {
      const { unmount } = show(code);
      expect(screen.getByText(sentence, { exact: false })).toBeTruthy();
      unmount();
    }
  });

  it('en anglais, la phrase est traduite', () => {
    show(RAW, 'en');
    expect(
      screen.getByText('The AI service rejected the request.', {
        exact: false,
      }),
    ).toBeTruthy();
    expect(screen.getByText('Technical detail')).toBeTruthy();
  });
});
