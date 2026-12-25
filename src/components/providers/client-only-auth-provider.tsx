'use client';

import type { ReactNode } from 'react';
import { ConvexAuthNextjsClientProvider } from '@convex-dev/auth/nextjs/client';

// AUTH CONTEXT FOR THE PUBLIC PAGES, WITHOUT TOUCHING THE COOKIE ON THE SERVER.
//
// `ConvexAuthNextjsServerProvider` (used by the `(app)` group) is an async
// server component that calls `cookies()`. Rendered above a page, it makes the
// route dynamic: no static HTML, no ISR, every visit and every bot hit runs a
// function (the cost incident of Dec 2026, see
// tests/unit/public-pages-static.test.ts).
//
// The public pages `(site)` therefore mount the client half of the same
// provider ALONE, with no `serverState`. It then reads the access token from
// `localStorage`, where the sign-in (and every visit to an `(app)` page)
// stored it, and refreshes it through `/api/auth`, which swaps in the httpOnly
// refresh-token cookie on the server. A signed-in member still sees the bell,
// the badges and the account menu; the only difference is that the header is
// resolved after hydration instead of in the served HTML (see
// `SiteHeader`, whose islands reserve their width meanwhile).
//
// KNOWN LIMIT: a browser that holds the session cookie but an empty
// `localStorage` (site data partly cleared) looks signed out on public pages
// until the next `(app)` page, whose server provider hands the state over.
// Private pages are unaffected: the middleware gates them on the cookie.
//
// `ConvexAuthNextjsClientProvider` is not exported by `@convex-dev/auth`
// 0.0.100: the `./nextjs/client` entry is added by `patches/@convex-dev__auth.patch`.
//
// `shouldHandleCode={false}`: a `?code=` in the URL is exchanged by the
// middleware (`convexAuthNextjsMiddleware`) before any page renders. Without
// this, the client provider would try to consume an unrelated `code` query
// parameter of a public page.
//
// `storageNamespace`: the provider defaults it to `NEXT_PUBLIC_CONVEX_URL` and
// throws while prerendering when that variable is missing, which is the case on
// a preview deployment without a Convex URL. The explicit value is the same
// string whenever the variable is set, so the token key stays shared with the
// server provider of the `(app)` group.
const STORAGE_NAMESPACE =
  process.env.NEXT_PUBLIC_CONVEX_URL || 'convex-url-not-set';

export function ClientOnlyAuthProvider({ children }: { children: ReactNode }) {
  return (
    <ConvexAuthNextjsClientProvider
      shouldHandleCode={false}
      storageNamespace={STORAGE_NAMESPACE}
    >
      {children}
    </ConvexAuthNextjsClientProvider>
  );
}
