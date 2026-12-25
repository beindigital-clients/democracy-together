'use client';

import type { ReactNode } from 'react';
import { ConvexReactClient } from 'convex/react';
import { ConvexAuthNextjsProvider } from '@convex-dev/auth/nextjs';

// `unsavedChangesWarning: false` — R-12 / member A-12.
//
// By default (`BaseConvexClientOptions.unsavedChangesWarning`, "true in
// browsers": node_modules/convex/dist/esm-types/browser/sync/client.d.ts),
// the client sets a `beforeunload` which, while a mutation is in flight,
// opens the native dialog "Are you sure you want to leave? Your changes may
// not be saved." (browser/sync/client.js, BaseConvexClient constructor).
// Here that dialog fired when leaving `/recherche` after a mere
// gesture — the in-flight mutation was `recordPublicationView`, or a similar
// background write: nothing the user had typed, and a message in
// English whatever the site's language (measured on 27/09). No screen
// relies on this warning: forms await their response with the
// button greyed out, and a lost counter write doesn't deserve a dialog.
//
// REMAINING, out of reach of any option: `ConvexAuthProvider`
// (@convex-dev/auth/dist/react/client.js) sets its own `beforeunload`
// during token refresh (`isRefreshingToken`), with the same
// English text. The window is short (the duration of a call to /api/auth);
// it is not configurable in the repository's version 0.0.94.
// Public pages are prerendered at build time, which evaluates this module on the
// build machine. A preview deployment may have no Convex URL: a placeholder
// keeps the build alive (the client then simply never connects), where an
// undefined address made the constructor throw and failed every preview build.
// Production is protected elsewhere: `fetchPublicQuery` throws without the URL
// and the Vercel production build refuses to publish the fallback.
const convex = new ConvexReactClient(
  process.env.NEXT_PUBLIC_CONVEX_URL || 'https://convex-url-not-set.invalid',
  {
    unsavedChangesWarning: false,
  },
);

export function ConvexClientProvider({ children }: { children: ReactNode }) {
  return (
    <ConvexAuthNextjsProvider client={convex}>
      {children}
    </ConvexAuthNextjsProvider>
  );
}
