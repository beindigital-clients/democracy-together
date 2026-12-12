import { test, expect } from '@playwright/test';
import { lienDuMenu } from './_nav';

test.use({ locale: 'fr-FR' });

// Active page indicator in the nav: the section of the current page keeps
// the accent underline (`data-current`), and in the panel the page link
// carries aria-current="page".
test('nav : la page courante est marquée active', async ({ page }) => {
  const banner = page.getByRole('banner');
  const publications = banner.getByRole('button', {
    name: 'Publications',
    exact: true,
  });

  await page.goto('/fr/bibliotheque');
  await expect(publications).toHaveAttribute('data-current', 'true');
  await expect(
    banner.getByRole('button', { name: 'Qui sommes-nous', exact: true }),
  ).not.toHaveAttribute('data-current', 'true');
  await expect(
    await lienDuMenu(page, 'Publications', 'Bibliothèque'),
  ).toHaveAttribute('aria-current', 'page');
  // another entry is not marked active
  await expect(
    banner.getByRole('link', { name: 'À propos', exact: true }),
  ).not.toHaveAttribute('aria-current', 'page');

  // subpage: /bibliotheque/<slug> keeps "Bibliothèque" active
  await page.goto('/fr/bibliotheque/etat-democratie-afrique-europe');
  await expect(publications).toHaveAttribute('data-current', 'true');
  await expect(
    await lienDuMenu(page, 'Publications', 'Bibliothèque'),
  ).toHaveAttribute('aria-current', 'page');
});
