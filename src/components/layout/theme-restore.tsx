'use client';

import { useLayoutEffect } from 'react';
import { applyInitialTheme } from '@/lib/theme';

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
