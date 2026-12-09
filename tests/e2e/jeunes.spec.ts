import { test, expect } from '@playwright/test';

test.use({ locale: 'fr-FR' });

test('jeunes : toutes les sections du hub (F-40)', async ({ page }) => {
  await page.goto('/fr/jeunes');

  await expect(page.getByRole('heading', { level: 1 })).toContainText('agir');
  // Journey: 4 steps
  await expect(
    page.getByRole('heading', { name: 'Quatre étapes, à ton rythme' }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Découvrir' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Mentorer' })).toBeVisible();
  // Gamification
  await expect(
    page.getByRole('heading', { name: 'Ta progression compte' }),
  ).toBeVisible();
  // Programs
  await expect(
    page.getByRole('heading', { name: 'Les programmes' }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Mentorat', exact: true }),
  ).toBeVisible();
  // Mentoring + testimonial + stats
  await expect(
    page.getByRole('heading', { name: 'Un binôme, pas un formulaire' }),
  ).toBeVisible();
  await expect(page.getByText('Jeunes engagés')).toBeVisible();
  // CTA → the youth application section of the same page (QA INT-004)
  await expect(
    page.getByRole('heading', { name: 'Prêt à rejoindre le hub ?' }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Créer mon profil' }).click();
  await expect(page).toHaveURL(/\/fr\/jeunes#rejoindre$/);
});

test('jeunes : accès via la nav + version EN (F-03/F-40)', async ({ page }) => {
  await page.goto('/fr');
  await page
    .getByRole('banner')
    .getByRole('link', { name: 'Jeunes', exact: true })
    .click();
  await expect(page).toHaveURL(/\/fr\/jeunes$/);

  await page.goto('/en/jeunes');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('act');
  await expect(
    page.getByRole('heading', { name: 'Four steps, at your own pace' }),
  ).toBeVisible();
});
