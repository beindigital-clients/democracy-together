import { expect, type Page } from '@playwright/test';

// Accessible name of a back-office navigation entry. Since QA A11Y-002 the
// name is computed from the link's content, so an entry with a waiting count
// reads "Candidatures 3 en attente (Administration)" and one without reads
// "Journal (Administration)". The count depends on the shared test data, so
// the pattern accepts both.
export function adminEntryName(label: string): RegExp {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(
    `^${escaped}(?: \\d+\\+? en attente)? \\(Administration\\)$`,
  );
}

// Below `lg` the entries fold behind a disclosure (QA INT-003): open it
// before reading or clicking them. No-op on wide screens, where the button
// is hidden.
export async function openAdminMenu(page: Page) {
  // Wait for the admin shell: before the session resolves, neither the nav
  // nor its button is on the page, and `isVisible()` does not wait.
  await page.getByRole('navigation', { name: 'Administration' }).waitFor();
  const button = page.getByRole('button', { name: /Menu d’administration/ });
  if (!(await button.isVisible())) return;
  // A click before hydration is lost: retry until the panel reports open.
  await expect(async () => {
    if ((await button.getAttribute('aria-expanded')) !== 'true') {
      await button.click();
    }
    await expect(button).toHaveAttribute('aria-expanded', 'true', {
      timeout: 1_000,
    });
  }).toPass({ timeout: 15_000 });
}
