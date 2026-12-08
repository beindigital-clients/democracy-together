// CLOUD SPACE — is this address safe to hand to the browser?
//
// `requestDownload` returns the storage address of a file. It comes from our
// own backend, but the page still checks it before navigating to it: only an
// https address, or one on the page's own origin, is followed. A plain-http
// address is accepted for a local development host only (the local Convex
// deployment serves files over http).

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

export function isSafeDownloadUrl(raw: string, base: string): boolean {
  let url: URL;
  let page: URL;
  try {
    page = new URL(base);
    url = new URL(raw, page);
  } catch {
    return false;
  }
  if (url.origin === page.origin && /^https?:$/.test(url.protocol)) return true;
  if (url.protocol === 'https:') return true;
  return url.protocol === 'http:' && LOCAL_HOSTS.has(url.hostname);
}
