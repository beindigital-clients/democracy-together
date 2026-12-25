import type { ReactNode } from 'react';
import { setRequestLocale } from 'next-intl/server';
import {
  ConvexAuthNextjsServerProvider,
  isAuthenticatedNextjs,
} from '@convex-dev/auth/nextjs/server';
import { ConvexClientProvider } from '@/components/providers/convex-client-provider';
import { SiteHeader } from '@/components/layout/site-header';
import { SiteFrame } from '@/components/layout/site-frame';

// PAGES THAT NEED THE SESSION ON THE SERVER: sign-in, member area, back
// office, payments, and the pages whose content depends on who reads them
// (members-only publications, the member directory). They stay dynamic, as the
// whole site used to be.
//
// The provider reads the session cookie and hands its state to the browser, so
// authenticated queries run from the first render. The header reads it too
// (audit F-13): the served HTML already carries the final layout of the
// account cluster, and nothing shifts after hydration.
export default async function AppLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const connecte = await isAuthenticatedNextjs();
  return (
    <ConvexAuthNextjsServerProvider>
      <ConvexClientProvider>
        <SiteFrame header={<SiteHeader connecte={connecte} />}>
          {children}
        </SiteFrame>
      </ConvexClientProvider>
    </ConvexAuthNextjsServerProvider>
  );
}
