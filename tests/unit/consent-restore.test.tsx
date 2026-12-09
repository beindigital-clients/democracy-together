// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { ConsentRestore } from '@/components/layout/theme-restore';
import { CONSENT_INIT_SCRIPT, CONSENT_KEY } from '@/lib/consent';

// QA VIS-001, follow-up. The head script flags <html data-consent> when a
// cookie choice is stored, so the stylesheet hides the server-rendered banner
// before paint. A `notFound()` thrown from a dynamic page makes React render
// <html> on the CLIENT, which strips every attribute the server did not
// render — `data-theme` (see theme-restore.test.tsx) and `data-consent`
// alike. The banner then flashed on those 404s for a visitor who had already
// chosen. `ConsentRestore` puts the attribute back.

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;

function clientRenderHtml(children?: React.ReactNode) {
  root = createRoot(document);
  act(() => {
    root!.render(
      <html>
        {/* eslint-disable-next-line @next/next/no-head-element -- this test client-renders the whole document, as React does on a 404 */}
        <head />
        <body>{children}</body>
      </html>,
    );
  });
}

beforeEach(() => {
  localStorage.clear();
  document.documentElement.removeAttribute('data-consent');
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
});

describe('choix de cookies rétabli quand React a vidé <html> (VIS-001)', () => {
  it('le rendu client de <html> efface bien data-consent', () => {
    localStorage.setItem(CONSENT_KEY, 'essential');
    // eslint-disable-next-line @typescript-eslint/no-implied-eval
    new Function(CONSENT_INIT_SCRIPT)();
    expect(document.documentElement.getAttribute('data-consent')).toBe(
      'essential',
    );
    clientRenderHtml();
    expect(document.documentElement.hasAttribute('data-consent')).toBe(false);
  });

  it('ConsentRestore remet le choix enregistré', () => {
    localStorage.setItem(CONSENT_KEY, 'all');
    clientRenderHtml(<ConsentRestore />);
    expect(document.documentElement.getAttribute('data-consent')).toBe('all');
  });

  it('sans choix enregistré, ne pose rien', () => {
    clientRenderHtml(<ConsentRestore />);
    expect(document.documentElement.hasAttribute('data-consent')).toBe(false);
  });
});
