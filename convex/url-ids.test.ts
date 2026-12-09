// @vitest-environment edge-runtime
import { describe, it, expect, afterEach, vi } from 'vitest';
import { convexTest } from 'convex-test';
import schema from './schema';
import { api } from './_generated/api';

const modules = import.meta.glob([
  './**/*.ts',
  './**/*.js',
  '!./**/*.test.ts',
  '!./**/*.d.ts',
  '!./auth.ts',
  '!./auth.config.ts',
  '!./http.ts',
]);

// QA FON-001 — an identifier read from the URL comes from anyone. With a
// `v.id(...)` argument, `/espace-membre/kohop/abc` (or an identifier from
// another table) made argument validation throw before the handler, and the
// page fell on the 500 screen where it must say "introuvable". Each query a
// page feeds with its URL identifier now answers "not found" (null, or an
// empty page) for an identifier that does not name a row of its table.
// Same rule as workspaces.getWorkspace.

const drains: (() => Promise<void>)[] = [];
function newT() {
  const t = convexTest(schema, modules);
  drains.push(() => t.finishAllScheduledFunctions(vi.runAllTimers));
  return t;
}
afterEach(async () => {
  vi.useFakeTimers();
  try {
    for (const drain of drains.splice(0)) await drain();
  } finally {
    vi.useRealTimers();
  }
});

async function setup() {
  const t = newT();
  const id = await t.run((ctx) =>
    ctx.db.insert('users', {
      role: 'admin',
      email: 'admin@example.org',
      name: 'Admin',
      reviewChief: true,
    }),
  );
  // A real identifier, but of ANOTHER table: it must read as unknown too.
  return { as: t.withIdentity({ subject: `${id}|s` }), otherTable: id };
}

// The identifiers as a page receives them: `string`, whatever the URL holds.
const asAny = (s: string) => s as never;

describe('Identifiants d’URL malformés : « introuvable », jamais une erreur', () => {
  it('KOHOP : dossier (chef de revue), rapports, dossier de l’auteur, relecture', async () => {
    const { as, otherTable } = await setup();
    for (const raw of ['abc', String(otherTable)]) {
      const id = asAny(raw);
      expect(
        await as.query(api.kohopChief.dossier, { contributionId: id }),
      ).toBeNull();
      expect(
        await as.query(api.kohopOriginality.reports, { contributionId: id }),
      ).toBeNull();
      expect(
        await as.query(api.kohop.getMine, { contributionId: id }),
      ).toBeNull();
      expect(
        await as.query(api.kohopReviews.assignment, { reviewerId: id }),
      ).toBeNull();
    }
  });

  it('mentorat et attestation de parcours', async () => {
    const { as, otherTable } = await setup();
    for (const raw of ['abc', String(otherTable)]) {
      const id = asAny(raw);
      expect(await as.query(api.mentoring.getPair, { pairId: id })).toBeNull();
      expect(
        await as.query(api.toolbox.getCertificate, { enrollmentId: id }),
      ).toBeNull();
    }
  });

  it('messagerie : conversation, messages et indicateur de frappe', async () => {
    const { as, otherTable } = await setup();
    for (const raw of ['abc', String(otherTable)]) {
      const conversationId = asAny(raw);
      expect(
        await as.query(api.social.messages.getConversation, {
          conversationId,
          headerOnly: true,
        }),
      ).toBeNull();
      expect(
        await as.query(api.social.messages.listMessages, {
          conversationId,
          paginationOpts: { numItems: 10, cursor: null },
        }),
      ).toMatchObject({ page: [], isDone: true });
      expect(
        await as.query(api.social.messages.typingState, { conversationId }),
      ).toBeNull();
    }
  });
});
