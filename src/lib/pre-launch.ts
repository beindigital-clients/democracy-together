// Pre-launch switch. While `DEMO_NOINDEX` is set on the deployment, the site is
// a demo: it must tell every crawler and every AI assistant to stay away, not
// only through the `X-Robots-Tag` header (next.config.ts) but also through the
// files that INVITE crawlers: robots.txt, the sitemap and /llms.txt.
//
// One variable, read in one place, so the three files cannot disagree. To
// launch: remove `DEMO_NOINDEX` and redeploy (docs/deploiement.md).
//
// Same rule as next.config.ts: any non-empty value turns it on.
export function isPreLaunch(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return Boolean(env.DEMO_NOINDEX);
}
