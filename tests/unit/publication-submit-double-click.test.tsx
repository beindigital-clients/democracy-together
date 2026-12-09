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
import { ConvexError } from 'convex/values';
import fr from '@/messages/fr.json';

// QA FON-002: a double click on "Envoyer pour validation" created two
// publications and two AI reviews. The button only turned busy AFTER the
// PDF check (`await looksLikePdf`), so the second click went through. The
// form now locks itself on the first click, before anything is awaited.
// (The server also deduplicates: convex/publications.test.ts.)

afterEach(cleanup);

const calls = vi.hoisted(() => ({
  submit: 0,
  upload: 0,
  keys: [] as unknown[],
  // Next failures to simulate, consumed one by one.
  failSubmit: 0,
  failUpload: 0,
  // Error thrown by the next failed submission (a plain "Server Error" when
  // unset).
  submitError: null,
}));

vi.mock('convex/react', async () => {
  const { getFunctionName } = await import('convex/server');
  // The submission is an action (it reads the PDF's bytes, FON-008), the
  // upload URL a mutation: both hooks share one fake.
  const fake = (ref: unknown) => async (args?: { submissionKey?: unknown }) => {
    if (getFunctionName(ref as never).endsWith('submitPublication')) {
      calls.submit += 1;
      calls.keys.push(args?.submissionKey);
      if (calls.failSubmit > 0) {
        calls.failSubmit -= 1;
        throw calls.submitError ?? new Error('Server Error');
      }
      return { id: 'p1', slug: 'p1' };
    }
    return 'https://upload.test';
  };
  return {
    useQuery: () => ({ _id: 'u1', role: 'membre', name: 'Awa Diop' }),
    useMutation: fake,
    useAction: fake,
  };
});
vi.mock('@/lib/upload', () => ({
  UPLOAD_FAILED: 'upload-failed',
  uploadWithProgress: async () => {
    calls.upload += 1;
    if (calls.failUpload > 0) {
      calls.failUpload -= 1;
      throw new Error('upload-failed');
    }
    return { storageId: `s${calls.upload}` };
  },
}));
vi.mock('@/i18n/navigation', () => ({
  Link: ({ children }: { children: ReactNode }) => children,
}));

const { PublicationSubmitForm } =
  await import('@/components/library/publication-submit-form');

const s = fr.library.submit;

function fillForm({ mount = true, content = '%PDF-1.7 test\n%%EOF' } = {}) {
  if (mount) {
    render(
      <NextIntlClientProvider locale="fr" messages={fr} timeZone="UTC">
        <PublicationSubmitForm />
      </NextIntlClientProvider>,
    );
  }
  fireEvent.change(screen.getByLabelText(s.fieldTitle, { exact: false }), {
    target: { value: 'Confiance institutionnelle' },
  });
  fireEvent.change(screen.getByLabelText(s.fieldAbstract, { exact: false }), {
    target: { value: 'Une enquête comparée sur la confiance publique.' },
  });
  const pdf = new File([content], 'note.pdf', {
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

  it('sends the idempotency key drawn when the form opened', async () => {
    Object.assign(calls, { submit: 0, upload: 0, keys: [] });
    fillForm();
    fireEvent.click(screen.getByRole('button', { name: s.submit }));
    await waitFor(() => expect(screen.getByText(s.successTitle)).toBeTruthy());
    expect(typeof calls.keys[0]).toBe('string');
    expect((calls.keys[0] as string).length).toBeGreaterThan(8);
  });
});

describe('publication submission failures release the form (FON-002)', () => {
  async function expectUsableAgain(message: string) {
    await waitFor(() => expect(screen.getByText(message)).toBeTruthy());
    const button = screen.getByRole('button', { name: s.submit });
    expect((button as HTMLButtonElement).disabled).toBe(false);
    return button;
  }

  it('after a failed submission, the same form can be sent again', async () => {
    Object.assign(calls, { submit: 0, upload: 0, keys: [], failSubmit: 1 });
    fillForm();
    fireEvent.click(screen.getByRole('button', { name: s.submit }));
    const button = await expectUsableAgain(s.errorGeneric);
    fireEvent.click(button);
    await waitFor(() => expect(screen.getByText(s.successTitle)).toBeTruthy());
    expect(calls.submit).toBe(2);
    // Nothing was created the first time: the retry is the same submission.
    expect(calls.keys[1]).toBe(calls.keys[0]);
  });

  it('after a failed upload, the same form can be sent again', async () => {
    Object.assign(calls, { submit: 0, upload: 0, keys: [], failUpload: 1 });
    fillForm();
    fireEvent.click(screen.getByRole('button', { name: s.submit }));
    const button = await expectUsableAgain(s.errorFile);
    fireEvent.click(button);
    await waitFor(() => expect(screen.getByText(s.successTitle)).toBeTruthy());
    expect(calls.upload).toBe(2);
    expect(calls.submit).toBe(1);
  });

  it('"Déposer un autre document" draws a new key', async () => {
    Object.assign(calls, { submit: 0, upload: 0, keys: [] });
    fillForm();
    fireEvent.click(screen.getByRole('button', { name: s.submit }));
    await waitFor(() => expect(screen.getByText(s.successTitle)).toBeTruthy());
    // Same mounted form: only the reset can change the key.
    fireEvent.click(screen.getByRole('button', { name: s.submitAnother }));
    fillForm({ mount: false });
    fireEvent.click(screen.getByRole('button', { name: s.submit }));
    await waitFor(() => expect(screen.getByText(s.successTitle)).toBeTruthy());
    expect(calls.keys[1]).not.toBe(calls.keys[0]);
  });
});

// QA FON-008: a file reduced to its `%PDF-1.4` header was accepted, and the
// AI analysis failed on it afterwards. The form refuses it at deposit time.
describe('publication submission refuses an incomplete PDF (FON-008)', () => {
  it('names the file error and uploads nothing', async () => {
    Object.assign(calls, { submit: 0, upload: 0, keys: [] });
    fillForm({ content: '%PDF-1.4' });
    fireEvent.click(screen.getByRole('button', { name: s.submit }));
    await waitFor(() => expect(screen.getByText(s.errorFileType)).toBeTruthy());
    expect(calls.upload).toBe(0);
    expect(calls.submit).toBe(0);
  });

  // The server reads the bytes too: its refusal is a ConvexError whose
  // message production masks, so the form reads the code from `data`.
  it('names the file error when the server refuses the PDF', async () => {
    const refused = new ConvexError('INVALID_FILE');
    refused.message = '[CONVEX A(publications:submitPublication)] Server Error';
    Object.assign(calls, {
      submit: 0,
      upload: 0,
      keys: [],
      failSubmit: 1,
      submitError: refused,
    });
    fillForm();
    fireEvent.click(screen.getByRole('button', { name: s.submit }));
    await waitFor(() => expect(screen.getByText(s.errorFileType)).toBeTruthy());
    expect(calls.submit).toBe(1);
    calls.submitError = null;
  });
});
