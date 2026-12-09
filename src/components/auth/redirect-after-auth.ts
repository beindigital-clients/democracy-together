import { useEffect, useState } from 'react';
import { useConvexAuth } from 'convex/react';
import { useRouter } from '@/i18n/navigation';
import { NEXT_PARAM, safeNextPath } from '@/lib/protected-routes';

// Redirects to `to` ONLY once the client session is confirmed.
// Avoids the race "signIn succeeded server-side but client state not yet
// propagated" that made the protected route bounce to /connexion.
// Returns a function to call after a successful signIn (arms the redirect).
// Delay beyond which a session confirmed server-side but silent on the
// client side is treated as a struggling service.
const STALL_MS = 8000;

// The page the visitor asked for before being sent to sign in (QA FON-007):
// the server-side gate puts it in `?suite=`. Read when the redirect is armed
// rather than via `useSearchParams`, which would force a Suspense boundary on
// prerendered pages. Only a same-origin relative path is followed
// (`safeNextPath`): `suite` is written by whoever wrote the link.
function requestedPage(): string | null {
  if (typeof window === 'undefined') return null;
  return safeNextPath(
    new URLSearchParams(window.location.search).get(NEXT_PARAM),
  );
}

export function useRedirectAfterAuth(fallback: string = '/espace-membre') {
  const { isAuthenticated } = useConvexAuth();
  const router = useRouter();
  const [to, setTo] = useState<string | null>(null);

  useEffect(() => {
    if (to && isAuthenticated) {
      router.replace(to);
    }
  }, [to, isAuthenticated, router]);

  // If the client session NEVER confirms (Convex websocket cut: CSP,
  // proxy, outage), the button stayed greyed out without a word — measured on
  // 27/09, 15 s after the code. The server, however, did open the session
  // (cookie set by /api/auth): we navigate, and the destination page's guard
  // says what is going on (`AuthGateLoading` announces the service is slow).
  useEffect(() => {
    if (!to || isAuthenticated) return;
    const id = setTimeout(() => router.replace(to), STALL_MS);
    return () => clearTimeout(id);
  }, [to, isAuthenticated, router]);

  return () => setTo(requestedPage() ?? fallback);
}

// A link to another sign-in screen (password <-> e-mail code) that keeps the
// requested page: switching method must not lose it. Computed after mount,
// like `requestedPage`, so server and first client render agree.
export function useKeepNextParam(href: string): string {
  const [out, setOut] = useState(href);
  useEffect(() => {
    const next = requestedPage();
    setOut(next ? `${href}?${NEXT_PARAM}=${encodeURIComponent(next)}` : href);
  }, [href]);
  return out;
}
