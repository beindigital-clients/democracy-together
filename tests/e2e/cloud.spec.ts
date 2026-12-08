import { test, expect, type Browser, type Page } from '@playwright/test';
import {
  getOtp,
  provisionUser,
  resetCloudLimits,
  signInWithCode,
} from './_helpers';

// CLOUD SPACE — the whole journey through the screens.
//
// A site administrator keeps the guest list at /admin/cloud. Guests have no
// site account: they open /fr/cloud, type their address, receive a code (read
// back here through the dev oracle) and get a 30-day session. This spec follows
// a manager, a contributor, a reader and a stranger through it, and checks the
// promises that matter: a stranger gets nowhere, a reader sees no write
// control, a download goes through a one-time ticket, a new upload adds a
// version, a trashed document can be restored, and removing a guest closes the
// door on their open page.

test.use({ locale: 'fr-FR' });
test.describe.configure({ mode: 'serial' });

const STAMP = Date.now();
const mail = (who: string) =>
  `e2e_cloud_${who}_${STAMP}@democracytogether.test`;
const ADMIN = mail('admin');
const MANAGER = mail('gestionnaire');
const WRITER = mail('contributeur');
const READER = mail('lecteur');
const STRANGER = mail('inconnu');

// Names carry the run's stamp: the dev deployment keeps its documents from one
// run to the next, and a name is unique within a folder.
const DOC = `statuts-${STAMP}.pdf`;
const DRAFT = `brouillon-${STAMP}.pdf`;
// The sentence the page shows for a refused code (src/lib/cloud/errors.ts).
// Waiting for THIS text, not for any `alert`: Next's route announcer is an
// `alert` too, and it is there before the server has answered.
const WRONG_CODE_MESSAGE = /Ce code n.est pas valide/;
const PDF_V1 = Buffer.from('%PDF-1.4 e2e premier etat du document');
const PDF_V2 = Buffer.from('%PDF-1.7 e2e second etat du document');

async function freshPage(browser: Browser) {
  const context = await browser.newContext({
    storageState: { cookies: [], origins: [] },
    locale: 'fr-FR',
  });
  return { context, page: await context.newPage() };
}

// The document's own row button: its name starts with the file name. An
// unanchored match also catches the upload list's "Annuler l'envoi de …" button
// while a file is still on its way, and a click there cancels the upload.
function rowOf(page: Page, name: string) {
  return page
    .getByRole('button', { name: new RegExp(`^${name.replace('.', '\\.')}`) })
    .first();
}

async function cloudSignIn(page: Page, email: string) {
  await page.goto('/fr/cloud');
  await page.getByLabel('Adresse e-mail').fill(email);
  await page.getByRole('button', { name: 'Recevoir un code' }).click();
  await page.getByLabel('Code de vérification').fill(await getOtp(email));
  await page.getByRole('button', { name: 'Valider le code' }).click();
  await expect(
    page.getByRole('button', { name: 'Se déconnecter' }),
  ).toBeVisible();
}

test.beforeAll(() => {
  // The doors are rate-limited per address block: replayed runs start clean.
  resetCloudLimits();
});

test('un administrateur ouvre la liste des invités', async ({ browser }) => {
  await provisionUser(ADMIN, 'admin');
  const { context, page } = await freshPage(browser);
  await signInWithCode(page, ADMIN);
  await page.goto('/fr/admin/cloud');
  await expect(
    page.getByRole('textbox', { name: 'Adresse de l’espace cloud' }),
  ).toHaveValue(/\/fr\/cloud$/);

  for (const [email, role] of [
    [MANAGER, 'Gestionnaire'],
    [WRITER, 'Contributeur'],
    [READER, 'Lecteur'],
  ] as const) {
    await page.getByLabel('Adresse e-mail', { exact: true }).fill(email);
    await page.getByRole('combobox', { name: 'Rôle', exact: true }).click();
    await page.getByRole('option', { name: role }).click();
    await page.getByRole('button', { name: 'Ajouter à la liste' }).click();
    await expect(
      page.getByRole('button', { name: `Retirer ${email}` }),
    ).toBeVisible();
  }
  await context.close();
});

test('un inconnu n’entre pas, et rien ne dit qu’il est inconnu', async ({
  browser,
}) => {
  const { context, page } = await freshPage(browser);
  await page.goto('/fr/cloud');
  await page.getByLabel('Adresse e-mail').fill(STRANGER);
  await page.getByRole('button', { name: 'Recevoir un code' }).click();
  // The same next step as for a guest.
  await expect(page.getByLabel('Code de vérification')).toBeVisible();
  await page.getByLabel('Code de vérification').fill('123456');
  await page.getByRole('button', { name: 'Valider le code' }).click();
  await expect(page.getByText(WRONG_CODE_MESSAGE)).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Se déconnecter' }),
  ).toHaveCount(0);
  await context.close();
});

test('un code faux ne suffit pas, le bon ouvre la session', async ({
  browser,
}) => {
  const { context, page } = await freshPage(browser);
  await page.goto('/fr/cloud');
  await page.getByLabel('Adresse e-mail').fill(READER);
  await page.getByRole('button', { name: 'Recevoir un code' }).click();
  const good = await getOtp(READER);
  const bad = good === '000000' ? '000001' : '000000';
  await page.getByLabel('Code de vérification').fill(bad);
  await page.getByRole('button', { name: 'Valider le code' }).click();
  // Next's own route announcer is an empty `alert`: wait for the app's text.
  await expect(page.getByText(WRONG_CODE_MESSAGE)).toBeVisible();
  await page.getByLabel('Code de vérification').fill(good);
  await page.getByRole('button', { name: 'Valider le code' }).click();
  await expect(
    page.getByRole('button', { name: 'Se déconnecter' }),
  ).toBeVisible();
  await context.close();
});

test('un gestionnaire dépose un document, puis une nouvelle version', async ({
  browser,
}) => {
  const { context, page } = await freshPage(browser);
  await cloudSignIn(page, MANAGER);
  await page.locator('input[type="file"]').first().setInputFiles({
    name: DOC,
    mimeType: 'application/pdf',
    buffer: PDF_V1,
  });
  const row = rowOf(page, DOC);
  await expect(row).toBeVisible({ timeout: 20_000 });

  // The history panel: a second upload onto the document is a new version.
  await row.click();
  await expect(page.getByText('Historique')).toBeVisible({ timeout: 20_000 });
  await page.locator('dialog[open] input[type="file"]').setInputFiles({
    name: DOC,
    mimeType: 'application/pdf',
    buffer: PDF_V2,
  });
  // "Nouvelle version" is also the button's label: wait for the version itself.
  await expect(page.getByText('Version 2 (actuelle)')).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByText('Version 1', { exact: true })).toBeVisible();
  await context.close();
});

test('un lecteur voit le document, sans aucun contrôle d’écriture', async ({
  browser,
}) => {
  const { context, page } = await freshPage(browser);
  await cloudSignIn(page, READER);
  await expect(page.getByText(DOC).first()).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Nouveau dossier' }),
  ).toHaveCount(0);
  await expect(page.getByText('Choisir des fichiers')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Corbeille' })).toHaveCount(0);

  // The menu offers reading only.
  await page.getByRole('button', { name: `Actions pour ${DOC}` }).click();
  await expect(page.getByRole('menuitem', { name: 'Ouvrir' })).toBeVisible();
  await expect(
    page.getByRole('menuitem', { name: 'Télécharger' }),
  ).toBeVisible();
  await expect(
    page.getByRole('menuitem', { name: 'Mettre à la corbeille' }),
  ).toHaveCount(0);
  await expect(page.getByRole('menuitem', { name: 'Renommer' })).toHaveCount(0);
  await context.close();
});

test('le téléchargement passe par un ticket, et rend les octets du dernier état', async ({
  browser,
}) => {
  const { context, page } = await freshPage(browser);
  await cloudSignIn(page, READER);
  await page.getByRole('button', { name: `Actions pour ${DOC}` }).click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('menuitem', { name: 'Télécharger' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe(DOC);
  // The address is a one-time ticket, never a storage address.
  expect(download.url()).toMatch(/\/cloud\/file\?ticket=[0-9a-f]{64}$/);
  const path = await download.path();
  const { readFileSync } = await import('node:fs');
  expect(readFileSync(path)).toEqual(PDF_V2);

  // Spent: the same address is now a 404.
  const again = await page.request.get(download.url());
  expect(again.status()).toBe(404);
  await context.close();
});

test('un contributeur met son dépôt à la corbeille, un gestionnaire le restaure', async ({
  browser,
}) => {
  const writer = await freshPage(browser);
  await cloudSignIn(writer.page, WRITER);
  await writer.page.locator('input[type="file"]').first().setInputFiles({
    name: DRAFT,
    mimeType: 'application/pdf',
    buffer: PDF_V1,
  });
  await expect(rowOf(writer.page, DRAFT)).toBeVisible({ timeout: 20_000 });
  await writer.page
    .getByRole('button', { name: `Actions pour ${DRAFT}` })
    .click();
  await writer.page
    .getByRole('menuitem', { name: 'Mettre à la corbeille' })
    .click();
  await writer.page
    .getByRole('button', { name: 'Mettre à la corbeille' })
    .last()
    .click();
  // Gone from the list of documents (the finished upload still shows its name
  // in the upload log, so look for the document's own row and menu).
  await expect(
    writer.page.getByRole('button', { name: `Actions pour ${DRAFT}` }),
  ).toHaveCount(0);
  // The contributor cannot touch someone else's document.
  await writer.page
    .getByRole('button', { name: `Actions pour ${DOC}` })
    .click();
  await expect(
    writer.page.getByRole('menuitem', { name: 'Mettre à la corbeille' }),
  ).toHaveCount(0);
  await writer.context.close();

  const boss = await freshPage(browser);
  await cloudSignIn(boss.page, MANAGER);
  await boss.page.getByRole('button', { name: 'Corbeille' }).click();
  await expect(boss.page.getByText(DRAFT).first()).toBeVisible();
  await boss.page
    .getByRole('button', { name: /Restaurer/ })
    .first()
    .click();
  await boss.page.getByRole('button', { name: 'Documents' }).click();
  await expect(rowOf(boss.page, DRAFT)).toBeVisible();
  await boss.context.close();
});

test('retirer un invité ferme la porte à sa page déjà ouverte, et le journal le dit', async ({
  browser,
}) => {
  const reader = await freshPage(browser);
  await cloudSignIn(reader.page, READER);

  const admin = await freshPage(browser);
  await signInWithCode(admin.page, ADMIN);
  await admin.page.goto('/fr/admin/cloud');
  await admin.page.getByRole('button', { name: `Retirer ${READER}` }).click();
  await admin.page.getByRole('button', { name: 'Retirer l’invité' }).click();
  await expect(
    admin.page.getByRole('button', { name: `Retirer ${READER}` }),
  ).toHaveCount(0);

  // The open page falls back to the sign-in step, with no reload needed or
  // after one at most.
  await reader.page.reload();
  await expect(reader.page.getByLabel('Adresse e-mail')).toBeVisible();
  await expect(
    reader.page.getByRole('button', { name: 'Se déconnecter' }),
  ).toHaveCount(0);

  // The journal keeps what the removed guest did, and who removed them.
  await admin.page.reload();
  await expect(admin.page.getByText(READER).first()).toBeVisible();
  await expect(
    admin.page.getByRole('cell', { name: 'Document téléchargé' }).first(),
  ).toBeVisible();
  await expect(
    admin.page.getByRole('cell', { name: 'Invité retiré' }).first(),
  ).toBeVisible();
  await reader.context.close();
  await admin.context.close();
});
