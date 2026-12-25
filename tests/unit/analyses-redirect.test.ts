import { describe, it, expect, vi } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

// INT-016 — the footer's "Bibliothèque" link pointed at /fr/analyses, which
// answered a TEMPORARY 307 to /fr/bibliotheque: one extra round trip per
// click, and a redirect search engines are told not to remember.

const redirect = vi.fn();
const permanentRedirect = vi.fn();
vi.mock('@/i18n/navigation', () => ({
  redirect: (...args: unknown[]) => redirect(...args),
  permanentRedirect: (...args: unknown[]) => permanentRedirect(...args),
}));

const { default: AnalysesPage } =
  await import('@/app/[locale]/(site)/analyses/page');

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory()
      ? files(p)
      : /\.tsx?$/.test(name) && !/\.test\./.test(name)
        ? [p]
        : [];
  });
}

describe('Ancienne adresse /analyses (INT-016)', () => {
  it('aucun lien interne ne pointe plus vers /analyses', () => {
    const offenders = files('src').filter((f) =>
      /['"`]\/analyses['"`/?#]/.test(readFileSync(f, 'utf8')),
    );
    expect(offenders).toEqual([]);
  });

  it('redirige de façon PERMANENTE vers la bibliothèque, dans la langue', async () => {
    await AnalysesPage({ params: Promise.resolve({ locale: 'en' }) });
    expect(permanentRedirect).toHaveBeenCalledWith({
      href: '/bibliotheque',
      locale: 'en',
    });
    expect(redirect).not.toHaveBeenCalled();
  });
});
