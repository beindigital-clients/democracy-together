// @vitest-environment happy-dom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import {
  render,
  screen,
  fireEvent,
  cleanup,
  act,
} from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import fr from '@/messages/fr.json';

afterEach(cleanup);

// FON-104 (pre-launch QA, 09/12): in the media library, a file that is not an
// image (an executable renamed .png) ended with "Le téléversement a échoué.
// Réessayez." — an invitation to retry a file that will never be accepted.
// The form now says the FORMAT is refused: before sending when the browser
// already knows the type, and after the server's check otherwise.

const convex = vi.hoisted(() => ({
  generateUploadUrl: vi.fn(() => Promise.resolve('https://upload.test')),
  finalize: vi.fn((_args?: unknown) => Promise.resolve('m1')),
}));

vi.mock('convex/react', () => ({
  useQuery: () => [],
  useMutation: () => convex.generateUploadUrl,
  useAction: () => convex.finalize,
}));

vi.mock('@/lib/upload', () => ({
  UPLOAD_FAILED: 'upload-failed',
  uploadWithProgress: () => Promise.resolve({ storageId: 's1' }),
}));

const { default: AdminContentMedia } =
  await import('@/app/[locale]/(app)/admin/contenus/medias/page');
const { ActionFeedbackProvider } =
  await import('@/components/admin/action-feedback');

beforeEach(() => {
  convex.generateUploadUrl.mockClear();
  convex.finalize.mockReset();
  convex.finalize.mockResolvedValue('m1');
});

function afficher() {
  render(
    <NextIntlClientProvider locale="fr" messages={fr}>
      <ActionFeedbackProvider>
        <AdminContentMedia />
      </ActionFeedbackProvider>
    </NextIntlClientProvider>,
  );
}

function choisir(file: File) {
  const input = screen.getByLabelText('Fichier');
  fireEvent.change(input, { target: { files: [file] } });
  fireEvent.change(screen.getByLabelText('Texte alternatif'), {
    target: { value: 'Affiche de la rencontre' },
  });
  return input;
}

// Submits the form itself: happy-dom's constraint validation does not see a
// file set through `fireEvent.change`, and would block the submission.
function envoyer() {
  fireEvent.submit(
    screen.getByRole('button', { name: 'Téléverser' }).closest('form')!,
  );
}

describe('Médiathèque — format refusé (FON-104)', () => {
  it('le champ annonce les formats acceptés au navigateur (`accept`)', () => {
    afficher();
    const input = screen.getByLabelText('Fichier');
    expect(input.getAttribute('accept')).toContain('image/png');
  });

  it('un type que le navigateur connaît et qui n’est pas accepté est refusé AVANT l’envoi', async () => {
    afficher();
    const input = choisir(
      new File(['MZ'], 'setup.exe', { type: 'application/x-msdownload' }),
    );
    await act(async () => {
      envoyer();
    });
    expect(convex.generateUploadUrl).not.toHaveBeenCalled();
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(document.body.textContent).toContain(fr.contentAdmin.md_typeRefused);
    expect(document.body.textContent).not.toContain(
      fr.contentAdmin.md_uploadFailed,
    );
  });

  it('un faux PNG refusé par le serveur : le message nomme le format, sans inviter à réessayer', async () => {
    convex.finalize.mockRejectedValue(
      new Error(
        '[CONVEX A(contenus/media:finalizeUpload)] Uncaught Error: INVALID_FILE',
      ),
    );
    afficher();
    const input = choisir(new File(['MZ'], 'photo.png', { type: 'image/png' }));
    await act(async () => {
      envoyer();
    });
    expect(convex.finalize).toHaveBeenCalled();
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(document.body.textContent).toContain(
      fr.admin.feedbackErr_INVALID_FILE,
    );
    expect(document.body.textContent).not.toContain(
      fr.contentAdmin.md_uploadFailed,
    );
  });
});

// INT-008 (pre-launch QA, 09/12): without a file, the browser's bubble ("Please
// select a file.", in the browser's language) showed instead of the form's
// own message. The form validates itself (`noValidate`).
describe('Médiathèque — fichier manquant (INT-008)', () => {
  it('désactive la bulle native et affiche le message de l’application', async () => {
    afficher();
    const form = screen
      .getByRole('button', { name: 'Téléverser' })
      .closest('form')!;
    expect(form.noValidate).toBe(true);
    fireEvent.change(screen.getByLabelText('Texte alternatif'), {
      target: { value: 'Affiche de la rencontre' },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Téléverser' }));
    });
    const input = screen.getByLabelText('Fichier');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(document.body.textContent).toContain(
      fr.contentAdmin.md_fileRequired,
    );
    expect(convex.generateUploadUrl).not.toHaveBeenCalled();
  });
});
