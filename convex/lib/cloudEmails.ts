import { emailDocument, emailKit } from './emailLayout';
import { sendEmail } from '../email';
import { CLOUD_LIMITS } from './cloud';

// THE CLOUD SPACE'S E-MAIL: one message, the verification code. French only
// for now (the cloud space is French, GLOSSARY.md). It says nothing about the
// documents and carries no link: the guest types the code on the page they
// already have open.

const MINUTES = CLOUD_LIMITS.codeTtlMs / 60000;

export function cloudCodeEmail(code: string): {
  subject: string;
  html: string;
} {
  const kit = emailKit('fr');
  const title = 'Votre code pour l’espace cloud';
  const intro =
    'Voici votre code de vérification pour ouvrir l’espace cloud de Democracy Together.';
  const html = emailDocument({
    loc: 'fr',
    title,
    preheader: intro,
    body:
      kit.paragraph(intro) +
      kit.code(code) +
      kit.note(
        `Ce code est valable ${MINUTES} minutes. Si vous n’avez rien demandé, ignorez ce message : personne n’entre sans le code.`,
      ),
  });
  return { subject: `${title} · Democracy Together`, html };
}

export async function sendCloudCodeEmail(to: string, code: string) {
  const { subject, html } = cloudCodeEmail(code);
  await sendEmail({ to, subject, html });
}
