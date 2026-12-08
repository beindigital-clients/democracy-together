import { httpAction } from './_generated/server';
import { internal } from './_generated/api';

// CLOUD SPACE — SERVING A DOCUMENT (GET /cloud/file?ticket=…).
//
// The only road a stored file takes out of the cloud space. A ticket comes
// from `cloudFiles.requestDownload` (a guest's session, a journal line) and is
// spent here: 60 seconds, once. `consumeTicket` checks the session, the guest
// and the document again at this very moment, so removing a guest or trashing
// a document cuts access even for a ticket issued a second ago.
//
// Every failure is the same bare 404: no hint of which check failed.
//
// Separate from `http.ts` (which mounts Convex Auth and is not loaded by the
// tests): this module is exercised through a test router.

// ASCII-only fallback plus the RFC 5987 form for the real name.
function contentDisposition(kind: 'open' | 'download', name: string): string {
  const ascii = name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  const encoded = encodeURIComponent(name).replace(
    /['()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  const type = kind === 'open' ? 'inline' : 'attachment';
  return `${type}; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

export const serveFile = httpAction(async (ctx, req) => {
  const ticket = new URL(req.url).searchParams.get('ticket') ?? '';
  const target = await ctx.runMutation(internal.cloudFiles.consumeTicket, {
    ticket,
  });
  if (!target) return notFound();
  const blob = await ctx.storage.get(target.storageId);
  if (!blob) return notFound();
  return new Response(blob, {
    status: 200,
    headers: {
      // The type recognized from the bytes at upload, never the browser's.
      'Content-Type': target.contentType,
      'Content-Disposition': contentDisposition(target.kind, target.name),
      // A ticket address must not be kept by a cache or guessed by a sniffer.
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    },
  });
});

function notFound() {
  return new Response('Not Found', {
    status: 404,
    headers: { 'Cache-Control': 'no-store' },
  });
}
