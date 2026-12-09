// Light/dark theme: ONE rule, used by the inline head script (before paint)
// and by `ThemeRestore` (after React client-rendered <html>).
//
// The theme is a visual preference with no SEO stakes, so localStorage is
// legitimate here. Without a SAVED preference, the system's decides
// (`prefers-color-scheme`): measured on 27/09, a browser set to dark arrived
// in light mode until it had touched the toggle.

export const THEME_STORAGE_KEY = 'dt-theme';

/** The theme to apply: the saved choice, else the system's, else light. */
export function initialTheme(): 'light' | 'dark' {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    const dark = saved
      ? saved === 'dark'
      : window.matchMedia('(prefers-color-scheme: dark)').matches;
    return dark ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

/** Sets `data-theme` on <html>. */
export function applyInitialTheme(): void {
  document.documentElement.setAttribute('data-theme', initialTheme());
}

// Applies the theme before paint (anti-flash). Self-contained string: it
// runs before any bundle, so it cannot import `initialTheme`; the unit test
// checks that both give the same answer.
export const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem('${THEME_STORAGE_KEY}');var d=t?t==='dark':window.matchMedia('(prefers-color-scheme: dark)').matches;document.documentElement.setAttribute('data-theme',d?'dark':'light');}catch(e){document.documentElement.setAttribute('data-theme','light');}})();`;
