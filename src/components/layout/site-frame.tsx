import type { ReactNode } from 'react';
import { getTranslations } from 'next-intl/server';
import { SiteFooter } from '@/components/layout/site-footer';
import { MotionProvider } from '@/components/motion/motion-provider';
import { CookieConsent } from '@/components/legal/cookie-consent';
import { AudienceBeacon } from '@/components/analytics/audience-beacon';

// The frame shared by the `(site)` and `(app)` groups: skip link, header slot,
// `<main>`, footer, cookie banner and audience beacon. Only the header differs
// (the `(app)` one is resolved with the session on the server), hence the slot.
// It must be rendered INSIDE the group's Convex provider: the audience beacon
// calls a mutation.
export async function SiteFrame({
  header,
  children,
}: {
  header: ReactNode;
  children: ReactNode;
}) {
  const tSite = await getTranslations('site');
  return (
    <MotionProvider>
      {/* Skip link (RGAA 12.7): twelve tab presses separated the first focus
          from the content (measured on 27/09). Invisible until keyboard
          focus, first focusable element of the page. */}
      <a
        href="#contenu"
        className="sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-4 focus:z-[100] focus:rounded-sm focus:bg-accent focus:px-4 focus:py-2 focus:text-accent-contrast focus:outline focus:outline-2 focus:outline-offset-2 focus:outline-accent"
      >
        {tSite('skipToContent')}
      </a>
      {header}
      <main id="contenu" className="flex-1">
        {children}
      </main>
      <SiteFooter />
      <CookieConsent />
      {/* First-party, cookieless audience measurement (F-66). */}
      <AudienceBeacon />
    </MotionProvider>
  );
}
