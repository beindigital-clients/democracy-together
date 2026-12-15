// Public origin of the site, for every link written into an e-mail or a
// redirect built by the backend.
//
// There is NO default host. A silent fallback (`localhost`, or the beta host)
// turns a missing variable into e-mails whose links point nowhere, or at the
// wrong site, and nobody notices until a member complains. A missing
// `SITE_URL` fails loudly instead, where the link is built.
export function requireSiteUrl(): string {
  const raw = process.env.SITE_URL?.trim();
  if (!raw) {
    throw new Error(
      'SITE_URL is not set on this Convex deployment: refusing to build links on a default host.',
    );
  }
  return raw.replace(/\/+$/, '');
}
