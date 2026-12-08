# 0001 — Cloud-space guests live outside the site's accounts

Status: accepted (2026-12-08, with the client's go-ahead on the design round).

## Context

The cloud space is where the team and its partners exchange Democracy Together
documents, with a trace of who did what. Access follows the "Andes" model: one
shareable link, then an e-mail address checked against a list, then a code sent
by e-mail.

The site already has e-mail sign-in by code (`convex/otp.ts`, Convex Auth), and
every access guard reads the **rank** of a site account (`requireNetworkRole`,
about 35 call sites). Self-registration is closed: an account exists only after
an approval.

## Decision

A cloud guest is **not** a site account. Guests have their own list
(`cloudGuests`), their own codes (`cloudCodes`), their own sessions
(`cloudSessions`) and their own three roles (reader, contributor, manager).
Sessions are opaque 256-bit tokens, passed as an argument to every cloud
function and stored only as a hash. The site's administrators keep the list
from `/admin/cloud`.

## Why

- Reusing site accounts would turn every guest into a platform user. Any rank
  or status the account carried, now or later, would reach the cloud space, and
  the cloud space's guests would reach site functions. The failure mode is a
  leak, which is the one thing this feature must not produce.
- Convex Auth refuses an address with no account (`NO_SELF_SIGNUP`). Making an
  exception for guests would weaken a rule the rest of the site relies on.
- Removing a guest must end their access at once and keep their journal lines.
  With a separate list, "removed" is one flag that the session guard reads on
  every call.

## Consequences

- One more authentication path to maintain and to test. It is small and sits in
  `convex/cloudAccess.ts` and `convex/lib/cloudSession.ts`; the rest of the
  site is untouched.
- The token lives in the guest's browser (`localStorage`), not in an httpOnly
  cookie, so a script injected into the page could read it. The site's
  Content-Security-Policy is the defence, and sessions last 30 days (a guest removed by an administrator loses the session at once).
- Guests are outside the "my data" export and account deletion flows. An
  administrator removes a guest on request; the journal keeps the lines, which
  is the point of a trace.
