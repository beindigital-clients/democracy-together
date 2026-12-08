import { httpRouter } from 'convex/server';
import { httpAction } from './_generated/server';
import { auth } from './auth';
import { processWebhook } from './payments/webhooks';
import type { ProviderId } from './lib/payments/validators';
import { unsubscribeOneClick, unsubscribeRedirect } from './newsletterHttp';
import {
  cvUpload,
  cvUploadPreflight,
  unsubscribeOneClick as cercleUnsubscribeOneClick,
  unsubscribeRedirect as cercleUnsubscribeRedirect,
} from './cercleHttp';
import { serveFile as serveCloudFile } from './cloudHttp';

const http = httpRouter();

// Mounts the Convex Auth HTTP routes (callbacks, tokens).
auth.addHttpRoutes(http);

// Payment provider webhooks (F-27/F-28) — to be declared with each one
// using the address `<CONVEX_SITE_URL>/payments/webhook/<prestataire>`
// (docs/backlog/paiements.md). The body is read as RAW TEXT: the signature
// covers the received bytes. The logic lives in convex/payments/webhooks.ts
// — tested without this file, which convex-test does not load.
function webhookRoute(provider: ProviderId) {
  return httpAction(async (ctx, req) => {
    const rawBody = await req.text();
    const outcome = await processWebhook(ctx, provider, rawBody, (name) =>
      req.headers.get(name),
    );
    return new Response(outcome.body, {
      status: outcome.status,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  });
}

for (const provider of ['stripe', 'fake'] as const) {
  http.route({
    path: `/payments/webhook/${provider}`,
    method: 'POST',
    handler: webhookRoute(provider),
  });
}
// Newsletter — one-click unsubscribe (RFC 8058), target of the campaigns'
// `List-Unsubscribe` header (convex/newsletterHttp.ts).
http.route({
  path: '/newsletter/unsubscribe',
  method: 'POST',
  handler: unsubscribeOneClick,
});
http.route({
  path: '/newsletter/unsubscribe',
  method: 'GET',
  handler: unsubscribeRedirect,
});

// Cercle des Amis — anonymous CV upload (convex/cercleHttp.ts). The browser
// posts the file here, never straight to storage: this is where size and PDF
// signature are checked.
http.route({ path: '/cercle/cv', method: 'POST', handler: cvUpload });

// Cloud space — the only road a stored document takes out: a one-time,
// 60-second ticket from `cloudFiles.requestDownload` (convex/cloudHttp.ts).
http.route({ path: '/cloud/file', method: 'GET', handler: serveCloudFile });
http.route({
  path: '/cercle/cv',
  method: 'OPTIONS',
  handler: cvUploadPreflight,
});

// Cercle des Amis — one-click unsubscribe of its mailing list
// (convex/cercleHttp.ts), target of every Cercle message's List-Unsubscribe.
http.route({
  path: '/cercle/unsubscribe',
  method: 'POST',
  handler: cercleUnsubscribeOneClick,
});
http.route({
  path: '/cercle/unsubscribe',
  method: 'GET',
  handler: cercleUnsubscribeRedirect,
});

export default http;
