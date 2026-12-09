// @vitest-environment happy-dom
import { describe, it, expect, vi, afterEach } from 'vitest';
import type { ReactNode } from 'react';
import {
  render,
  screen,
  cleanup,
  fireEvent,
  waitFor,
} from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import fr from '@/messages/fr.json';

// QA FON-002: a double click on "Envoyer pour validation" created two
// publications and two AI reviews. The button only turned busy AFTER the
// PDF check (`await looksLikePdf`), so the second click went through. The
// form now locks itself on the first click, before anything is awaited.
// (The server also deduplicates: convex/publications.test.ts.)

afterEach(cleanup);

const calls = vi.hoisted(() => ({ submit: 0, upload: 0 }));

vi.mock('convex/react', async () => {
  const { getFunctionName } = await import('convex/server');
  return {
    useQuery: () => ({ _id: 'u1', role: 'membre', name: 'Awa Diop' }),
    useMutation: (ref: unknown) => async () => {
      if (getFunctionName(ref as never).endsWith('submitPublication')) {
        calls.submit += 1;
        return { id: 'p1', slug: 'p1' };
      }
      return 'https://upload.test';
    },
  };
});
vi.mock('@/lib/upload', () => ({
  UPLOAD_FAILED: 'upload-failed',
  uploadWithProgress: async () => {
    calls.upload += 1;
    return { storageId: `s${calls.upload}` };
  },
}));
vi.mock('@/i18n/navigation', () => ({
  Link: ({ children }: { children: ReactNode }) => children,
}));

const { PublicationSubmitForm } =
  await import('@/components/library/publication-submit-form');

const s = fr.library.submit;

function fillForm() {
  render(
    <NextIntlClientProvider locale="fr" messages={fr} timeZone="UTC">
      <PublicationSubmitForm />
    </NextIntlClientProvider>,
  );
  fireEvent.change(screen.getByLabelText(s.fieldTitle, { exact: false }), {
    target: { value: 'Confiance institutionnelle' },
  });
  fireEvent.change(screen.getByLabelText(s.fieldAbstract, { exact: false }), {
    target: { value: 'Une enquête comparée sur la confiance publique.' },
  });
  const pdf = new File(['%PDF-1.7 test'], 'note.pdf', {
    type: 'application/pdf',
  });
  fireEvent.change(screen.getByLabelText(s.fieldFile, { exact: false }), {
    target: { files: [pdf] },
  });
}

describe('publication submission double click (FON-002)', () => {
  it('sends a single submission for two quick clicks', async () => {
    calls.submit = 0;
    calls.upload = 0;
    fillForm();
    const button = screen.getByRole('button', { name: s.submit });
    fireEvent.click(button);
    fireEvent.click(button);
    await waitFor(() => expect(screen.getByText(s.successTitle)).toBeTruthy());
    expect(calls.upload).toBe(1);
    expect(calls.submit).toBe(1);
  });
});
