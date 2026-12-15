// Backend tests build e-mail links through `requireSiteUrl()`, which has no
// default host on purpose. Give every test a site origin; a test that needs
// the variable missing (convex/siteUrl.test.ts) stubs it empty itself.
process.env.SITE_URL ??= 'https://site.test';
