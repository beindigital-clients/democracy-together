// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { ReactNode } from 'react';
import { renderToString } from 'react-dom/server';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import fr from '@/messages/fr.json';
import { CookieConsent } from '@/components/legal/cookie-consent';
import { CONSENT_INIT_SCRIPT, readConsent } from '@/lib/consent';

// QA PERF-003: the banner was rendered only after hydration
// (`useState(false)` + `useEffect`). On a first visit it was the largest
// element painted, so the mobile LCP waited for the whole JavaScript bundle
// (4.4 to 6.2 s). The banner now ships in the served HTML and is painted
// with the first frame; a visitor who already chose has it hidden before
// paint by an inline script, exactly like the theme.
//
// The consent rules do not move: nothing counts as consent until the
// visitor clicks, and the choice is still stored in localStorage only.

function wrap(node: ReactNode) {
  return (
    <NextIntlClientProvider locale="fr" messages={fr} timeZone="UTC">
      {node}
    </NextIntlClientProvider>
  );
}

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.removeAttribute('data-consent');
});
afterEach(cleanup);

describe('cookie banner in the served HTML (PERF-003)', () => {
  it('is part of the server render, so it paints before hydration', () => {
    const html = renderToString(wrap(<CookieConsent />));
    expect(html).toContain(fr.cookies.reject);
    expect(html).toContain(fr.cookies.accept);
  });

  it('is visible on a first visit once hydrated', () => {
    render(wrap(<CookieConsent />));
    expect(
      screen.getByRole('region', { name: fr.cookies.ariaLabel }),
    ).toBeTruthy();
  });

  it('is removed after hydration when a choice is already stored', () => {
    window.localStorage.setItem('dt-cookie-consent', 'essential');
    render(wrap(<CookieConsent />));
    expect(
      screen.queryByRole('region', { name: fr.cookies.ariaLabel }),
    ).toBeNull();
  });

  it('records the objection and disappears on "Essentiels uniquement"', () => {
    render(wrap(<CookieConsent />));
    fireEvent.click(screen.getByRole('button', { name: fr.cookies.reject }));
    expect(readConsent()).toBe('essential');
    expect(
      screen.queryByRole('region', { name: fr.cookies.ariaLabel }),
    ).toBeNull();
  });
});

describe('pre-paint consent flag (PERF-003)', () => {
  function runInitScript() {
    // Runs the exact string the layout inlines in <head>: a constant from
    // the codebase, not user input.
    // eslint-disable-next-line @typescript-eslint/no-implied-eval
    new Function(CONSENT_INIT_SCRIPT)();
  }

  it.each(['all', 'essential'] as const)(
    'flags <html> when "%s" is stored, so the banner is hidden before paint',
    (value) => {
      window.localStorage.setItem('dt-cookie-consent', value);
      runInitScript();
      expect(document.documentElement.getAttribute('data-consent')).toBe(value);
    },
  );

  it.each([null, 'oui', ''])(
    'leaves <html> unflagged for a missing or invalid value (%s)',
    (value) => {
      if (value !== null)
        window.localStorage.setItem('dt-cookie-consent', value);
      runInitScript();
      expect(document.documentElement.hasAttribute('data-consent')).toBe(false);
    },
  );
});
