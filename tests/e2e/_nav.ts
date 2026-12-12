import type { Locator, Page } from '@playwright/test';
import { ouvrirPanneau } from './_panneau';

// Header menu in three sections (proposal A, 12/12): the page links live in
// a panel that a section button opens. This opens it from `rubrique` and
// returns the link named `lien`, ready to click or to inspect. Through
// `ouvrirPanneau`, so that a click landing before hydration is retried and
// logged like the other panels (F-13).
export async function lienDuMenu(
  page: Page,
  rubrique: string,
  lien: string,
): Promise<Locator> {
  const banner = page.getByRole('banner');
  const cible = banner.getByRole('link', { name: lien, exact: true });
  await ouvrirPanneau(
    banner.getByRole('button', { name: rubrique, exact: true }),
    cible,
    `menu « ${rubrique} »`,
  );
  return cible;
}
