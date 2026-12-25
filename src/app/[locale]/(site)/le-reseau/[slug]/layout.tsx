import { setRequestLocale } from 'next-intl/server';

// The segment's `not-found.tsx` reads the locale through next-intl without
// receiving `params`. On a cached (ISR) route that lookup falls back to the
// request headers, which turns the render dynamic and answers 500
// (DYNAMIC_SERVER_USAGE). Pinning the locale here, in the layout that wraps the
// not-found boundary, keeps the render static.
export default async function OrgSlugLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return children;
}
