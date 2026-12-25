import { describe, it, expect, vi, beforeEach } from 'vitest';

// QA 09/12, INT-014: the F-43 peer review was hidden from the navigation when
// KOHOP opened (D-13), but its screens still answered by address, even to an
// Ami: /espace-membre/manuscrits, /admin/revue, /admin/mes-relectures. While
// `LEGACY_PEER_REVIEW_UI` is false, each one now redirects to its KOHOP
// counterpart. The tables and the data stay untouched.

const redirect = vi.fn();
vi.mock('@/i18n/navigation', () => ({
  redirect: (...args: unknown[]) => redirect(...args),
}));
// The manuscripts layout also names the page; not under test here.
vi.mock('next-intl/server', () => ({
  getTranslations: async () => (k: string) => k,
}));

beforeEach(() => redirect.mockReset());

const params = Promise.resolve({ locale: 'es' });

const LAYOUTS = {
  manuscripts: () =>
    import('@/app/[locale]/(app)/espace-membre/manuscrits/layout'),
  review: () => import('@/app/[locale]/(app)/admin/revue/layout'),
  myReviews: () => import('@/app/[locale]/(app)/admin/mes-relectures/layout'),
};

const CASES = [
  ['manuscripts', '/espace-membre/kohop'],
  ['review', '/admin/kohop'],
  ['myReviews', '/espace-membre/relectures'],
] as const;

describe('Legacy peer review routes (INT-014)', () => {
  for (const [name, href] of CASES) {
    it(`${name} redirects to ${href}`, async () => {
      const { default: Layout } = await LAYOUTS[name]();
      await Layout({ children: null, params });
      expect(redirect).toHaveBeenCalledWith({ href, locale: 'es' });
    });
  }
});
