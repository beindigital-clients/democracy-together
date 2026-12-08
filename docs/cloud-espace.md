# Cloud space — decisions and hand-over notes

A private place where the Democracy Together team and its partners exchange
documents, with a trace of who did what. Vocabulary: `GLOSSARY.md`. The main
choice and its reasons: `docs/adr/0001-cloud-guests-outside-site-accounts.md`.

Everything marked **to confirm** is a placeholder awaited from the client.

## 1. How a guest gets in

1. The guest opens the shareable link `/cloud` and types an e-mail address.
2. If the address is on the guest list, a six-digit code is e-mailed (valid 15
   minutes, five tries). The answer on screen is the same for every address:
   the page never says who is on the list.
3. The right code opens a session of 30 days (`CLOUD_LIMITS.sessionTtlMs`), counted from the code and never extended. No password exists.

Rules, all enforced by the server (`convex/cloudAccess.ts`):

- Caps on both doors: per address, per IP, and global (`cloudAccess` in
  `PUBLIC_FORM_LIMITS`). A wrong code costs an attempt; at five the code is
  burnt, the right one included.
- The code and the session token are stored only as hashes. The code hash is
  salted per row.
- A stranger, a removed guest and a wrong code give the same refusal and write
  nothing to the journal, so guessing addresses cannot fill it.
- Removing a guest ends their sessions at once and burns their pending code.
  Every cloud function re-reads the session and the guest, so there is no sweep
  to wait for.
- A cloud session is not a site identity: it opens no door of the site, and the
  guest list is reachable only by a site administrator.

## 2. Roles

| Role                     | Reads and downloads | Uploads, creates folders | Deletes     | Renames, moves, trash |
| ------------------------ | ------------------- | ------------------------ | ----------- | --------------------- |
| Reader (_lecteur_)       | yes                 | no                       | no          | no                    |
| Contributor              | yes                 | yes                      | own uploads | no                    |
| Manager (_gestionnaire_) | yes                 | yes                      | anything    | yes                   |

The client said "administrators can also delete and move". A site administrator
has no cloud session, so the cloud gets its own **manager** role, granted from
`/admin/cloud`. An administrator who wants to work in the cloud adds their own
address as a manager. **To confirm** with the client.

## 3. Documents

- Accepted: PDF, Word, Excel, PowerPoint, OpenDocument text and spreadsheet,
  images (PNG, JPEG, WebP), text, Markdown, CSV. Never executables or zip
  archives. The format is checked from the first bytes of the file, not from its
  name or the type the browser announces (`convex/lib/fileCheck.ts`, shared with
  the workspaces).
- 50 MB per file, checked on the stored size. Only the first 64 KB are read, so a
  large file never sits in the action's memory.
- Folders nest up to 8 levels. Two items with the same name in one folder are
  refused, case ignored.
- An upload onto an existing document adds a **version**. No version is ever
  replaced or edited; earlier ones stay downloadable.
- A deletion is a **trash**: the document is hidden from guests and kept for
  managers, who can restore it. A deleted folder hides everything inside it, and
  restoring it brings everything back.

## 4. How a document leaves the cloud

Convex storage URLs never expire and work for anyone who holds them, so none is
ever given out. `cloudFiles.requestDownload` writes the journal line and issues a
**ticket**: valid 60 seconds, usable once, tied to the session that asked. The
HTTP action `GET /cloud/file?ticket=…` (`convex/cloudHttp.ts`) spends it and
checks the session, the guest and the document again at that moment. Every
refusal is the same bare 404. Responses carry `Cache-Control: private,
no-store` and `X-Content-Type-Options: nosniff`.

## 5. Traceability

`cloudJournal` is append-only: one writer (`convex/lib/cloudJournal.ts`), and a
test fails if any code path patches, replaces or deletes a line. Each line copies
the actor's address and the target's name as text, so it stays readable after a
guest is removed or a document is trashed.

Recorded: code requests, sign-ins (and failures for a listed address),
sign-outs, guest added / re-roled / removed, folder created / renamed / moved /
deleted / restored, document uploaded / new version / opened / downloaded /
renamed / moved / deleted / restored.

- Every guest sees the history of a document they can see (`fileHistory`).
- The full journal is for site administrators (`/admin/cloud`).
- The platform's own audit log (`auditLog`) is a different thing and is not used
  here.

## 6. Housekeeping

An hourly job (`cloud-purge-expired`, `convex/cloudMaintenance.ts`) deletes
expired codes, ended sessions and spent or expired tickets. The journal is never
purged. **To confirm:** how long the journal is kept (today: forever, for as long
as the space exists).

## 7. Known limits

- The session token lives in `localStorage`. A script injected into the page
  could read it and use it for up to 30 days from anywhere (removing the guest ends it at once). The site's
  Content-Security-Policy is only a partial defence: `script-src` allows
  `'unsafe-inline'`, and `connect-src` allows `https://*.convex.cloud` and
  `*.convex.site`, so a stolen token could be sent to an attacker's own Convex
  deployment. Tightening it (a nonce-based `script-src`, a shorter lifetime or an
  idle timeout) is a site-wide decision, **to confirm**.
- The verification code travels from the request to the e-mail through a
  scheduled function's arguments, so it sits in the database for the few seconds
  before the send. It is valid 15 minutes and five tries, like the e-mail
  itself. The send is scheduled, not awaited, so a listed address and a stranger
  answer in the same time.
- Convex logs and drains may record function arguments, which include the
  session token. Do not forward cloud function arguments to an external log
  service without redacting `token`.
- `cloudAccess.me` reads the clock, so the page also keeps its own timer on the
  session's end. Every write re-checks the session on its own.
- A browser upload that is never attached (`generateUploadUrl` then nothing)
  leaves a blob in storage that no table points at. The upload cap (60 an hour
  per guest) bounds it; there is no sweeper yet.
- The interface is French only for now. The cloud has no entry in
  `messages/*.json`.
- Guests are outside the site's "my data" export and account deletion. An
  administrator removes a guest on request; the journal keeps the lines.

## 8. Setting it up

- The code e-mail goes through the site's sender (`convex/email.ts`): the
  deployment needs `AUTH_RESEND_KEY` and a verified sender, like the sign-in
  codes. Without a provider the send fails and the log says so; the page still
  answers the same.
- `CONVEX_SITE_URL` (set by Convex) is what the ticket address is built from.
- Add the first guests from `/admin/cloud`, then share `/fr/cloud`.

## 9. Proof

Unit (convex-test): `convex/cloud-access.test.ts`, `cloud-admin.test.ts`,
`cloud-files.test.ts`, `cloud-http.test.ts`, `cloud-purge.test.ts`, and the pure
logic of the interface in `src/lib/cloud/*.test.ts`.

End to end (Playwright): `tests/e2e/cloud.spec.ts` follows an administrator, a
manager, a contributor, a reader and a stranger through the screens: the guest
list, a refused stranger, a wrong then a right code, an upload and a new
version, a reader with no write control, a download through the one-time ticket
(bytes compared, ticket spent afterwards), the trash and its restore, and the
removal of a guest whose page is already open. It needs a deployment with
`AUTH_DEV_OTP=true`; `cloudDev:resetAccessLimits` clears the rate-limit counters
between runs, because a spec replayed from one machine meets the per-IP cap on
purpose. Never run it against production.
