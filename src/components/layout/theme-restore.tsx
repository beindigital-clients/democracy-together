'use client';

import { useLayoutEffect } from 'react';
import { applyInitialTheme } from '@/lib/theme';
import { readConsent } from '@/lib/consent';

// Puts `data-theme` back on <html> when React wiped it (QA VIS-001).
//
// A `notFound()` thrown from a dynamic page (/fr/actualites/x, /fr/membres/x…)
// ships a shell whose content React renders on the CLIENT. Client-rendering
// the <html> singleton strips every attribute the server did not render
// (`commitHostSingletonAcquisition`, react-dom), the `data-theme` set by the
// head script included, and that script, re-inserted by React, never runs
// again. The 404 then painted light for a dark-mode visitor.
//
// On a normal page the attribute is already there and nothing happens.
// `useLayoutEffect`: before the browser paints the client-rendered tree.
export function ThemeRestore() {
  useLayoutEffect(() => {
    if (!document.documentElement.hasAttribute('data-theme')) {
      applyInitialTheme();
    }
  }, []);
  return null;
}

// Same loss, same cure for the cookie choice (VIS-001 follow-up): the head
// script's <html data-consent> hides the server-rendered cookie banner before
// paint. Stripped by the client render, the banner flashed on those 404s for a
// visitor who had already chosen. Only READS the stored choice.
export function ConsentRestore() {
  useLayoutEffect(() => {
    const root = document.documentElement;
    if (root.hasAttribute('data-consent')) return;
    const choice = readConsent();
    if (choice) root.setAttribute('data-consent', choice);
  }, []);
  return null;
}
