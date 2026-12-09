// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { ThemeRestore } from '@/components/layout/theme-restore';
import { THEME_INIT_SCRIPT } from '@/lib/theme';

// QA VIS-001. A `notFound()` thrown from a dynamic page (/fr/actualites/x,
// /fr/membres/x…) ships a shell whose body React renders on the CLIENT. When
// React client-renders the <html> singleton it strips every attribute the
// server did not render (`commitHostSingletonAcquisition`, react-dom) — the
// `data-theme` the head script had just set included — and a script inserted
// by client rendering never runs. The 404 then painted light for a dark-mode
// visitor. `ThemeRestore`, mounted in the locale layout, puts the attribute
// back from the same source of truth as the head script.

function setSystemDark(dark: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: dark && query === '(prefers-color-scheme: dark)',
      media: query,
      addEventListener() {},
      removeEventListener() {},
    })),
  );
}

beforeEach(() => {
  document.documentElement.removeAttribute('data-theme');
  localStorage.clear();
  setSystemDark(false);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('thème rétabli quand React a vidé <html> (VIS-001)', () => {
  it('choix enregistré « sombre » : data-theme="dark"', () => {
    localStorage.setItem('dt-theme', 'dark');
    render(<ThemeRestore />);
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  });

  it('sans choix enregistré : suit le système (sombre)', () => {
    setSystemDark(true);
    render(<ThemeRestore />);
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  });

  it('sans choix ni système sombre : clair', () => {
    render(<ThemeRestore />);
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  });

  it('ne touche pas un thème déjà posé par le script de tête', () => {
    localStorage.setItem('dt-theme', 'dark');
    document.documentElement.setAttribute('data-theme', 'light');
    render(<ThemeRestore />);
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  });

  it('le script de tête applique la même règle', () => {
    localStorage.setItem('dt-theme', 'dark');
    // Runs the shipped inline script, as the browser does from <head>.
    // eslint-disable-next-line @typescript-eslint/no-implied-eval
    new Function(THEME_INIT_SCRIPT)();
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  });
});
