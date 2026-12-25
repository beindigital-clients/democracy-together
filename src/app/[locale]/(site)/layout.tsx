import type { ReactNode } from 'react';
import { setRequestLocale } from 'next-intl/server';
import { ClientOnlyAuthProvider } from '@/components/providers/client-only-auth-provider';
import { ConvexClientProvider } from '@/components/providers/convex-client-provider';
import { SiteHeader } from '@/components/layout/site-header';
import { SiteFrame } from '@/components/layout/site-frame';

// PUBLIC PAGES. Nothing here reads the session, the cookies or the headers on
// the server: the pages below can be prerendered and refreshed by ISR, so the
// CDN serves them (see tests/unit/public-pages-static.test.ts). The visitor's
// auth state is resolved in the browser, by the client-only provider.
export default async function SiteLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <ClientOnlyAuthProvider>
      <ConvexClientProvider>
        <SiteFrame header={<SiteHeader />}>{children}</SiteFrame>
      </ConvexClientProvider>
    </ClientOnlyAuthProvider>
  );
}
