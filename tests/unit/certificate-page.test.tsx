// @vitest-environment happy-dom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import fr from '@/messages/fr.json';
import en from '@/messages/en.json';
import es from '@/messages/es.json';
import pt from '@/messages/pt.json';
import ar from '@/messages/ar.json';

// VIS-102 (QA 09/12): the learning-path certificate.
// - The back link read "← ← Mes parcours": the <ArrowBack /> icon came on
//   top of an arrow already written in the message, in all five locales.
// - With no name on the account, it was "Décernée à <e-mail address>",
//   printed in large type. The query now gives `null` (see
//   convex/programmes.test.ts) and the page prints a neutral label.

afterEach(cleanup);

const cert: { value: unknown } = vi.hoisted(() => ({ value: undefined }));

vi.mock('convex/react', () => ({ useQuery: () => cert.value }));
vi.mock('next/navigation', () => ({
  useParams: () => ({ enrollmentId: 'e1' }),
}));
vi.mock('@/components/auth/auth-gate', () => ({
  AuthGate: ({ children }: { children: ReactNode }) => <>{children}</>,
  AuthGateLoading: () => null,
}));
vi.mock('@/i18n/navigation', () => ({
  Link: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: ReactNode;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const { default: CertificatePage } =
  await import('@/app/[locale]/(app)/espace-membre/parcours/attestation/[enrollmentId]/page');

const base = {
  pathTitle: 'Organiser une consultation',
  pathSlug: 'organiser-une-consultation',
  level: 'debutant',
  steps: 2,
  completedAt: Date.UTC(2026, 11, 9),
  code: 'DT-ABCD-1234',
};

function show(holderName: string | null) {
  cert.value = { ...base, holderName };
  render(
    <NextIntlClientProvider locale="fr" messages={fr} timeZone="UTC">
      <CertificatePage />
    </NextIntlClientProvider>,
  );
}

describe('Attestation de fin de parcours (VIS-102)', () => {
  it('le lien de retour ne porte qu’une flèche', () => {
    show('Alice Martin');
    const back = screen.getByRole('link', { name: /Mes parcours/ });
    expect(back.textContent?.trim()).toBe('Mes parcours');
  });

  it('aucun message de retour n’écrit sa propre flèche, dans les 5 langues', () => {
    for (const messages of [fr, en, es, pt, ar])
      expect(messages.toolbox.backToLearning).not.toMatch(/[←→]/);
  });

  it('imprime le nom du titulaire', () => {
    show('Alice Martin');
    expect(screen.getByText('Alice Martin')).toBeTruthy();
  });

  it('sans nom, un libellé neutre, jamais l’adresse ni un tiret', () => {
    show(null);
    const article = document.querySelector('article')!;
    expect(article.textContent).toContain(fr.toolbox.certificateHolderFallback);
    expect(article.textContent).not.toContain('@');
    expect(article.textContent).not.toMatch(/—/);
  });

  it('le libellé neutre existe dans les 5 langues', () => {
    for (const messages of [fr, en, es, pt, ar])
      expect(messages.toolbox.certificateHolderFallback).toBeTruthy();
  });
});
