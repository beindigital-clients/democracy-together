import { ConvexError, v } from 'convex/values';
import type { Doc, Id, TableNames } from './_generated/dataModel';
import { internal } from './_generated/api';
import { startDeletion } from './accounts';
import {
  internalMutation,
  internalQuery,
  type MutationCtx,
  type QueryCtx,
} from './_generated/server';
import { DEFAULT_SETTINGS } from './lib/aiModeration';
import { recordAudit } from './lib/audit';
import { AUDIT } from './lib/auditActions';
import { trackOrganizationStatus } from './lib/counters';
import { countryTerms } from './lib/directory';
import { deleteSubordinates } from './kohopUserData';
import {
  deleteLearningPathCascade,
  deleteProjectCallApplicationCascade,
  deleteProjectCallCascade,
  deleteToolboxResourceCascade,
} from './programmes';
import {
  collectUserData,
  deletePublicationCompletely,
  deleteTribunePost,
} from './lib/accountDeletion';
import { deleteContentEventCascade } from './lib/contenus/events';
import {
  QA_KOHOP_TITLE,
  insertOriginalityDossier,
} from './lib/kohopDemoDossier';
import { normalizeEmail } from './lib/onboarding';
import { roleRank } from './lib/roles';
import { organizationSearchText } from './lib/searchText';

// QA SETUP FROM THE CLI — internalMutation only: callable with
// `npx convex run qaSetup:<name>` (deploy credentials), NEVER by a client.
//
// The devAdmin helpers are guarded by AUTH_DEV_OTP, which is off on the live
// backend, and the back office needs a signed-in account. These functions let
// the team prepare a QA round there without either. Each one is narrowed to QA
// data so it cannot touch the client's content: a call whose title starts with
// "qa-", content titled "QA-", the eight QA accounts
// delivered+qa-<role>@resend.dev. The one exception is the AI moderation
// mode, a site-wide setting, limited to the modes that never publish on their
// own.

// Sets the AI moderation mode and keeps every other setting. `auto` is left
// out on purpose: it publishes without a human, which is not a QA decision.
export const setAiModerationMode = internalMutation({
  args: {
    mode: v.union(v.literal('off'), v.literal('shadow'), v.literal('assist')),
  },
  returns: v.object({
    mode: v.string(),
    previousMode: v.string(),
    version: v.number(),
  }),
  handler: async (ctx, { mode }) => {
    const existing = await ctx.db
      .query('aiModerationConfig')
      .withIndex('by_key', (q) => q.eq('key', 'default'))
      .unique();
    const now = Date.now();
    const previousMode = existing?.mode ?? DEFAULT_SETTINGS.mode;
    const version = (existing?.version ?? 0) + 1;
    if (existing) {
      await ctx.db.patch(existing._id, { mode, version, updatedAt: now });
    } else {
      await ctx.db.insert('aiModerationConfig', {
        ...DEFAULT_SETTINGS,
        eligibleTypes: [...DEFAULT_SETTINGS.eligibleTypes],
        key: 'default',
        mode,
        version,
        updatedAt: now,
      });
    }
    await recordAudit(ctx, {
      action: AUDIT.AI_MODERATION_CONFIGURED,
      metadata: { mode, previousMode, version, source: 'qaSetup' },
    });
    // `previousMode` is returned so the setting can be put back after QA.
    return { mode, previousMode, version };
  },
});

// Opens a published QA call (title "qa-…") now. A call opening in the future
// stays invisible to members until that date (QA M-14).
export const openQaCallNow = internalMutation({
  args: { slug: v.string() },
  returns: v.object({ opensAt: v.number(), closesAt: v.number() }),
  handler: async (ctx, { slug }) => {
    const call = await ctx.db
      .query('projectCalls')
      .withIndex('by_slug', (q) => q.eq('slug', slug))
      .unique();
    if (!call) throw new ConvexError('NOT_FOUND');
    if (!/^qa-/i.test(call.title.trim())) throw new ConvexError('NOT_QA');
    if (call.status !== 'published') throw new ConvexError('NOT_PUBLISHED');
    const now = Date.now();
    if (call.closesAt <= now) throw new ConvexError('CALL_CLOSED');
    await ctx.db.patch(call._id, { opensAt: now, updatedAt: now });
    await recordAudit(ctx, {
      action: AUDIT.PROJECT_CALL_SAVED,
      targetId: call._id,
      metadata: { title: call.title, source: 'qaSetup' },
    });
    return { opensAt: now, closesAt: call.closesAt };
  },
});

// Fixed slugs: the purge below removes exactly what these functions created.
const QA_PATH_SLUG = 'qa-parcours-de-test';
const QA_ORG_SLUG = 'qa-organisation-de-test';
// The QA accounts created for the round-by-role test plan.
const QA_ROLES = [
  'visiteur',
  'ami',
  'membre',
  'membre2',
  'moderateur',
  'chef',
  'editeur',
  'admin',
];
const QA_EMAILS = new Set(
  QA_ROLES.map((role) => `delivered+qa-${role}@resend.dev`),
);

async function qaAccount(ctx: MutationCtx, rawEmail: string) {
  const email = normalizeEmail(rawEmail);
  if (!QA_EMAILS.has(email)) throw new ConvexError('NOT_QA');
  const user = await ctx.db
    .query('users')
    .withIndex('email', (q) => q.eq('email', email))
    .first();
  if (!user) throw new ConvexError('NOT_FOUND');
  return user;
}

// A published learning path with two steps pointing at public pages, so a
// visitor can enrol and progress (QA V-06). Running it again returns the same
// path.
export const seedQaLearningPath = internalMutation({
  args: {},
  returns: v.object({ pathId: v.id('learningPaths'), created: v.boolean() }),
  handler: async (ctx) => {
    const existing = await ctx.db
      .query('learningPaths')
      .withIndex('by_slug', (q) => q.eq('slug', QA_PATH_SLUG))
      .unique();
    if (existing) return { pathId: existing._id, created: false };
    const now = Date.now();
    const pathId = await ctx.db.insert('learningPaths', {
      slug: QA_PATH_SLUG,
      title: 'QA-Parcours de test',
      summary:
        'Parcours créé pour la recette du site. Il sera supprimé à la fin des tests.',
      language: 'fr',
      level: 'debutant',
      themes: ['participation'],
      status: 'published',
      createdAt: now,
      updatedAt: now,
    });
    const steps = [
      { title: 'Découvrir la boîte à outils', url: '/boite-a-outils' },
      { title: 'Parcourir la bibliothèque', url: '/bibliotheque' },
    ];
    for (const [i, step] of steps.entries()) {
      await ctx.db.insert('learningPathSteps', {
        pathId,
        order: i + 1,
        ...step,
      });
    }
    await recordAudit(ctx, {
      action: AUDIT.TOOLBOX_PATH_SAVED,
      targetId: pathId,
      metadata: { slug: QA_PATH_SLUG, status: 'published', source: 'qaSetup' },
    });
    return { pathId, created: true };
  },
});

// An active organisation in the public directory, owned by an existing QA
// account, so that account can propose a revision of its profile (QA MO-09).
// No e-mail is sent. Running it again returns the same organisation.
export const seedQaOrganization = internalMutation({
  args: { ownerEmail: v.string() },
  returns: v.object({ orgId: v.id('organizations'), created: v.boolean() }),
  handler: async (ctx, { ownerEmail }) => {
    const owner = await qaAccount(ctx, ownerEmail);
    // The organisation space is a member's space, as after a normal approval.
    if (roleRank(owner.role) < roleRank('membre')) {
      throw new ConvexError('NOT_MEMBER');
    }
    const now = Date.now();
    const existing = await ctx.db
      .query('organizations')
      .withIndex('by_slug', (q) => q.eq('slug', QA_ORG_SLUG))
      .unique();
    if (existing) {
      const membership = await ctx.db
        .query('organizationMemberships')
        .withIndex('by_org_user', (q) =>
          q.eq('orgId', existing._id).eq('userId', owner._id),
        )
        .unique();
      if (!membership) {
        await ctx.db.insert('organizationMemberships', {
          userId: owner._id,
          orgId: existing._id,
          orgRole: 'owner',
          createdAt: now,
        });
      }
      return { orgId: existing._id, created: false };
    }
    const fields = {
      name: 'QA-Organisation de test',
      description:
        'Organisation créée pour la recette du site. Elle sera supprimée à la fin des tests.',
      country: 'FR',
    };
    const orgId = await ctx.db.insert('organizations', {
      ...fields,
      slug: QA_ORG_SLUG,
      region: 'europe-ouest',
      languages: ['fr'],
      themes: ['gouvernance'],
      status: 'active',
      createdAt: now,
      searchText: organizationSearchText(fields, countryTerms),
    });
    await trackOrganizationStatus(ctx, null, 'active');
    await ctx.db.insert('organizationMemberships', {
      userId: owner._id,
      orgId,
      orgRole: 'owner',
      createdAt: now,
    });
    await recordAudit(ctx, {
      action: AUDIT.ORGANIZATION_CREATED,
      targetId: orgId,
      metadata: { slug: QA_ORG_SLUG, status: 'active', source: 'qaSetup' },
    });
    return { orgId, created: true };
  },
});

// A KOHOP file at the decision stage with originality matches, the AI opinion
// per passage and a reviewer link synthesis, between two QA accounts, so the
// review chief's screen can be checked in full (QA CH-02). Only staff and the
// two accounts see it; it is never published. Running it again returns the
// same file.
export const seedQaKohopDossier = internalMutation({
  args: { authorEmail: v.string(), reviewerEmail: v.string() },
  returns: v.object({
    contributionId: v.id('kohopContributions'),
    created: v.boolean(),
  }),
  handler: async (ctx, { authorEmail, reviewerEmail }) => {
    const author = await qaAccount(ctx, authorEmail);
    const reviewer = await qaAccount(ctx, reviewerEmail);
    if (author._id === reviewer._id) throw new ConvexError('SAME_ACCOUNT');
    const existing = await findQaKohopDossiers(ctx);
    if (existing.length) {
      return { contributionId: existing[0]._id, created: false };
    }
    const contributionId = await insertOriginalityDossier(ctx, {
      authorId: author._id,
      reviewerUserId: reviewer._id,
      title: QA_KOHOP_TITLE,
    });
    return { contributionId, created: true };
  },
});

// The QA KOHOP files: authored by a QA account and carrying the fixed title.
async function findQaKohopDossiers(ctx: QueryCtx) {
  const qaUsers = [];
  for (const email of QA_EMAILS) {
    const user = await ctx.db
      .query('users')
      .withIndex('email', (q) => q.eq('email', email))
      .first();
    if (user) qaUsers.push(user);
  }
  const files = [];
  for (const user of qaUsers) {
    const authored = await ctx.db
      .query('kohopContributions')
      .withIndex('by_author', (q) => q.eq('authorUserId', user._id))
      .collect();
    files.push(...authored.filter((c) => c.title === QA_KOHOP_TITLE));
  }
  return files;
}

// Removes the QA path and the QA organisation created above, with everything
// attached to them (enrolments, progress, steps; memberships, revisions, logo
// files, follows) and the QA KOHOP file with its versions, reviewers, reviews,
// decisions, events, link checks, suggestions and originality reports.
// Publications filed under the organisation stay, detached from it. Nothing
// else is touched.
export const purgeQaSetupData = internalMutation({
  args: {},
  returns: v.object({
    paths: v.number(),
    organizations: v.number(),
    kohopDossiers: v.number(),
  }),
  handler: async (ctx) => await purgeQaSeeds(ctx),
});

async function purgeQaSeeds(ctx: MutationCtx) {
  let paths = 0;
  const path = await ctx.db
    .query('learningPaths')
    .withIndex('by_slug', (q) => q.eq('slug', QA_PATH_SLUG))
    .unique();
  if (path) {
    await deleteLearningPathCascade(ctx, path);
    paths = 1;
  }

  let organizations = 0;
  const org = await ctx.db
    .query('organizations')
    .withIndex('by_slug', (q) => q.eq('slug', QA_ORG_SLUG))
    .unique();
  if (org) {
    // A logo approved through a revision can be the same file as the
    // organisation's logo, and the normal flows delete some files while
    // keeping the row: delete each file once, and skip one already gone.
    const files = new Set<Id<'_storage'>>();
    const memberships = await ctx.db
      .query('organizationMemberships')
      .withIndex('by_org', (q) => q.eq('orgId', org._id))
      .collect();
    // Logo uploads have no index by organisation: read each member's own.
    for (const m of memberships) {
      const uploads = await ctx.db
        .query('organizationLogoUploads')
        .withIndex('by_uploader', (q) => q.eq('uploadedBy', m.userId))
        .collect();
      for (const u of uploads.filter((x) => x.orgId === org._id)) {
        files.add(u.fileId);
        await ctx.db.delete(u._id);
      }
      await ctx.db.delete(m._id);
    }
    const revisions = await ctx.db
      .query('organizationRevisions')
      .withIndex('by_org_and_status', (q) => q.eq('orgId', org._id))
      .collect();
    for (const r of revisions) {
      if (r.logoFileId) files.add(r.logoFileId);
      await ctx.db.delete(r._id);
    }
    const follows = await ctx.db
      .query('orgFollows')
      .withIndex('by_org', (q) => q.eq('orgId', org._id))
      .collect();
    for (const f of follows) await ctx.db.delete(f._id);
    if (org.logoFileId) files.add(org.logoFileId);
    for (const file of files) await deleteStorage(ctx, file);
    const publications = await ctx.db
      .query('publications')
      .withIndex('by_organization_and_status', (q) =>
        q.eq('organizationId', org._id),
      )
      .collect();
    for (const p of publications) {
      await ctx.db.patch(p._id, { organizationId: undefined });
    }
    await trackOrganizationStatus(ctx, org.status, null);
    await ctx.db.delete(org._id);
    organizations = 1;
  }
  const dossiers = await findQaKohopDossiers(ctx);
  for (const file of dossiers) {
    // Same removal as an account deletion: every attached row, a scheduled
    // publication, and the text's place in the originality index.
    await deleteSubordinates(ctx, file);
    await ctx.db.delete(file._id);
  }
  return { paths, organizations, kohopDossiers: dossiers.length };
}

async function deleteStorage(ctx: MutationCtx, id: Id<'_storage'>) {
  try {
    await ctx.storage.delete(id);
  } catch {
    // File already deleted by the normal flow: the purge carries on.
  }
}

// --- CLEAN-UP OF THE QA CAMPAIGN ON THE LIVE BACKEND ---------------------------
//
// Run by hand from the CLI, after approval, in this order:
//   npx convex run qaSetup:inventoryQaData '{}'
//   npx convex run qaSetup:purgeQaData \
//     '{"confirm":"PURGE-QA","dryRun":true,"testMarkerIds":[...]}'
//   npx convex run qaSetup:purgeQaData \
//     '{"confirm":"PURGE-QA","testMarkerIds":[...]}'
// `testMarkerIds`: the `id` of each inventory `content` row with
// `reason: "test-marker"` and `authorIsQa: false`, after a human checked it.
// The purge removes exactly what the inventory lists:
//  - the accounts of QA_PURGE_EMAILS (exact addresses, never a pattern) with
//    everything they own, through the account-deletion registry
//    (lib/accountDeletion.ts) — the same path as a GDPR erasure;
//  - content whose title starts with "QA-", "[QA" or "[TEST]", in the tables
//    of CONTENT_SOURCES, when a QA account wrote it or a QA seed created it.
//    A "[TEST]" title is test content whoever wrote it (the KOHOP test deposit
//    was made from a real account): it is listed with `authorIsQa: false`,
//    and goes only if its id is in `testMarkerIds`; any other such row aborts
//    the whole run. A "QA-" lookalike by a real author is listed
//    under `keptLookalikes` and never touched;
//  - the QA seeds of this file (path, organisation, KOHOP file);
//  - every row of `devOtpCodes`: plaintext sign-in codes, which production no
//    longer uses.
// Content goes BEFORE the accounts: account deletion keeps published texts
// de-attributed, and once the author link is cut a QA text could no longer be
// told apart from a real one.

const QA_PURGE_EMAILS = [
  ...QA_EMAILS,
  'delivered+qa-nouveau@resend.dev',
  'delivered+qa-adhesion@resend.dev',
];
const QA_MARKER = /^\s*(?:qa-|\[qa|\[test\])/i;
const TEST_MARKER = /^\s*\[test\]/i;
// Content rows per transaction: a KOHOP file or an event drags along up to a
// few hundred attached rows, so the batch stays small.
const CONTENT_BATCH = 25;
const CODES_BATCH = 500;

type ContentTable =
  | 'publications'
  | 'tribunePosts'
  | 'projectProposals'
  | 'kohopContributions'
  | 'projectCalls'
  | 'projectCallApplications'
  | 'learningPaths'
  | 'toolboxResources'
  | 'contentEvents'
  | 'contentNews'
  | 'contentPress'
  | 'contentReplays';

type Title = string | Partial<Record<string, string>>;
type Candidate = {
  table: ContentTable;
  id: string;
  title: string;
  author: Id<'users'> | undefined;
  seed: boolean;
};
type Reason = 'qa-author' | 'seed' | 'test-marker';

// The marked title, or null. Site content titles are per language: any
// language carrying the marker counts.
function markedTitle(title: Title): string | null {
  const values = typeof title === 'string' ? [title] : Object.values(title);
  return values.find((t): t is string => !!t && QA_MARKER.test(t)) ?? null;
}

async function scan<N extends ContentTable & TableNames>(
  ctx: QueryCtx,
  table: N,
  read: (doc: Doc<N>) => {
    title: Title;
    author: Id<'users'> | undefined;
    seed?: boolean;
  },
): Promise<Candidate[]> {
  // Full scan: these tables have no index on the title, and they are
  // editorial-sized (a few hundred rows).
  const out: Candidate[] = [];
  for await (const doc of ctx.db.query(table)) {
    const row = read(doc);
    const title = markedTitle(row.title);
    if (title === null) continue;
    out.push({
      table,
      id: doc._id,
      title,
      author: row.author,
      seed: row.seed ?? false,
    });
  }
  return out;
}

// Every marked row of the content tables. Authorship is the column each table
// has: the author, the creator, or — for site content, which keeps no creator
// — the last editor.
async function markedContent(ctx: QueryCtx): Promise<Candidate[]> {
  const byAuthor = (d: { title: Title; authorUserId?: Id<'users'> }) => ({
    title: d.title,
    author: d.authorUserId,
  });
  const byCreator = (d: { title: Title; createdBy?: Id<'users'> }) => ({
    title: d.title,
    author: d.createdBy,
  });
  const byEditor = (d: { title: Title; updatedBy?: Id<'users'> }) => ({
    title: d.title,
    author: d.updatedBy,
  });
  return [
    ...(await scan(ctx, 'publications', byAuthor)),
    ...(await scan(ctx, 'tribunePosts', byAuthor)),
    ...(await scan(ctx, 'projectProposals', byAuthor)),
    ...(await scan(ctx, 'kohopContributions', byAuthor)),
    ...(await scan(ctx, 'projectCalls', byCreator)),
    ...(await scan(ctx, 'projectCallApplications', (d) => ({
      title: d.title,
      author: d.userId,
    }))),
    ...(await scan(ctx, 'learningPaths', (d) => ({
      ...byCreator(d),
      seed: d.slug === QA_PATH_SLUG,
    }))),
    ...(await scan(ctx, 'toolboxResources', byCreator)),
    ...(await scan(ctx, 'contentEvents', byEditor)),
    ...(await scan(ctx, 'contentNews', byEditor)),
    ...(await scan(ctx, 'contentPress', byEditor)),
    ...(await scan(ctx, 'contentReplays', byEditor)),
  ];
}

function reasonFor(c: Candidate, qaIds: Set<Id<'users'>>): Reason | null {
  if (c.author && qaIds.has(c.author)) return 'qa-author';
  if (c.seed) return 'seed';
  if (TEST_MARKER.test(c.title)) return 'test-marker';
  return null;
}

// The QA accounts, by exact address. Nothing else is ever selected.
async function qaUsers(ctx: QueryCtx) {
  const found: Array<{ email: string; user: Doc<'users'> | null }> = [];
  for (const email of QA_PURGE_EMAILS) {
    const user = await ctx.db
      .query('users')
      .withIndex('email', (q) => q.eq('email', email))
      .first();
    found.push({ email, user });
  }
  return found;
}

async function selectQaContent(ctx: QueryCtx, qaIds: Set<Id<'users'>>) {
  const selected: Array<Candidate & { reason: Reason }> = [];
  const lookalikes: Candidate[] = [];
  for (const c of await markedContent(ctx)) {
    const reason = reasonFor(c, qaIds);
    if (reason) selected.push({ ...c, reason });
    else lookalikes.push(c);
  }
  return { selected, lookalikes };
}

async function countDevOtpCodes(ctx: QueryCtx) {
  let n = 0;
  for await (const _ of ctx.db.query('devOtpCodes')) n++;
  return n;
}

// Rows per deletion-registry module (one module per table or family of
// tables): what the account deletion will erase or de-attribute.
function rowCount(value: unknown): number {
  if (Array.isArray(value)) return value.length;
  if (value === null || value === undefined) return 0;
  if (typeof value !== 'object') return 1;
  const arrays = Object.values(value).filter(Array.isArray);
  if (arrays.length === 0) return 1;
  return arrays.reduce((sum, a) => sum + a.length, 0);
}

// --- What the cascades take along ---------------------------------------------
//
// Mirrors the deletions: for each row the purge removes, the dependent rows its
// cascade removes too (or detaches), and how many of those belong to someone
// outside the QA list — a real comment under a QA post, a real registration to
// a QA event, a real reviewer of a QA text. A human reads this before the run.

type Owners = { ids: Set<Id<'users'>>; emails: Set<string> };
type Impact = { dependents: Record<string, number>; nonQa: number };

class ImpactTally {
  dependents: Record<string, number> = {};
  nonQa = 0;
  constructor(private owners: Owners) {}
  // `owner`: the account the row belongs to, or its address when the row has
  // no account (registrations, external reviewers). Neither: a structural row.
  add(
    key: string,
    rows: Array<{ owner?: Id<'users'> | null; email?: string | null }>,
  ) {
    if (rows.length === 0) return;
    this.dependents[key] = (this.dependents[key] ?? 0) + rows.length;
    for (const r of rows) {
      if (r.owner) {
        if (!this.owners.ids.has(r.owner)) this.nonQa++;
      } else if (r.email && !this.owners.emails.has(r.email)) {
        this.nonQa++;
      }
    }
  }
  result(): Impact {
    return { dependents: this.dependents, nonQa: this.nonQa };
  }
}

const none = <T>(rows: T[]) => rows.map(() => ({}));

async function publicationImpact(
  ctx: QueryCtx,
  pub: Doc<'publications'>,
  tally: ImpactTally,
) {
  const id = pub._id;
  tally.add(
    'publicationViews',
    none(
      await ctx.db
        .query('publicationViews')
        .withIndex('by_publication', (q) => q.eq('publicationId', id))
        .collect(),
    ),
  );
  tally.add(
    'contentTranslations',
    none(
      await ctx.db
        .query('contentTranslations')
        .withIndex('by_source', (q) =>
          q.eq('sourceType', 'publication').eq('sourceId', id),
        )
        .collect(),
    ),
  );
  const extraction = await ctx.db
    .query('documentExtractions')
    .withIndex('by_publication', (q) => q.eq('publicationId', id))
    .unique();
  if (extraction) {
    tally.add('documentExtractions', [{}]);
    tally.add(
      'documentRenditions',
      none(
        await ctx.db
          .query('documentRenditions')
          .withIndex('by_extraction', (q) =>
            q.eq('extractionId', extraction._id),
          )
          .collect(),
      ),
    );
  }
  tally.add(
    'aiModerationReviews',
    none(
      await ctx.db
        .query('aiModerationReviews')
        .withIndex('by_publication', (q) => q.eq('publicationId', id))
        .collect(),
    ),
  );
  tally.add(
    'peerReviews',
    (
      await ctx.db
        .query('peerReviews')
        .withIndex('by_publication', (q) => q.eq('publicationId', id))
        .collect()
    ).map((r) => ({ owner: r.reviewerUserId })),
  );
  tally.add(
    'peerReviewAssignments',
    (
      await ctx.db
        .query('peerReviewAssignments')
        .withIndex('by_publication', (q) => q.eq('publicationId', id))
        .collect()
    ).map((r) => ({ owner: r.reviewerUserId })),
  );
}

async function tribunePostImpact(
  ctx: QueryCtx,
  postId: Id<'tribunePosts'>,
  tally: ImpactTally,
) {
  tally.add(
    'tribuneComments',
    (
      await ctx.db
        .query('tribuneComments')
        .withIndex('by_post', (q) => q.eq('postId', postId))
        .collect()
    ).map((c) => ({ owner: c.authorUserId })),
  );
  tally.add(
    'tribuneReactions',
    (
      await ctx.db
        .query('tribuneReactions')
        .withIndex('by_post_and_user', (q) => q.eq('postId', postId))
        .collect()
    ).map((r) => ({ owner: r.userId })),
  );
  tally.add(
    'contentTranslations',
    none(
      await ctx.db
        .query('contentTranslations')
        .withIndex('by_source', (q) =>
          q.eq('sourceType', 'tribunePost').eq('sourceId', postId),
        )
        .collect(),
    ),
  );
}

async function kohopImpact(
  ctx: QueryCtx,
  id: Id<'kohopContributions'>,
  tally: ImpactTally,
) {
  tally.add(
    'kohopVersions',
    (
      await ctx.db
        .query('kohopVersions')
        .withIndex('by_contribution_and_version', (q) =>
          q.eq('contributionId', id),
        )
        .collect()
    ).map((r) => ({ owner: r.createdBy })),
  );
  const reviewers = await ctx.db
    .query('kohopReviewers')
    .withIndex('by_contribution', (q) => q.eq('contributionId', id))
    .collect();
  const reviewerOwner = new Map(
    reviewers.map((r) => [r._id, { owner: r.userId, email: r.email }]),
  );
  tally.add(
    'kohopReviewers',
    reviewers.map((r) => ({ owner: r.userId, email: r.email })),
  );
  tally.add(
    'kohopReviews',
    (
      await ctx.db
        .query('kohopReviews')
        .withIndex('by_contribution', (q) => q.eq('contributionId', id))
        .collect()
    ).map((r) => reviewerOwner.get(r.reviewerId) ?? {}),
  );
  tally.add(
    'kohopLinkChecks',
    (
      await ctx.db
        .query('kohopLinkChecks')
        .withIndex('by_contribution', (q) => q.eq('contributionId', id))
        .collect()
    ).map((r) => reviewerOwner.get(r.reviewerId) ?? {}),
  );
  tally.add(
    'kohopDecisions',
    (
      await ctx.db
        .query('kohopDecisions')
        .withIndex('by_contribution', (q) => q.eq('contributionId', id))
        .collect()
    ).map((r) => ({ owner: r.decidedBy })),
  );
  tally.add(
    'kohopEvents',
    (
      await ctx.db
        .query('kohopEvents')
        .withIndex('by_contribution', (q) => q.eq('contributionId', id))
        .collect()
    ).map((r) => ({ owner: r.actorId })),
  );
  tally.add(
    'kohopSuggestions',
    none(
      await ctx.db
        .query('kohopSuggestions')
        .withIndex('by_contribution', (q) => q.eq('contributionId', id))
        .collect(),
    ),
  );
  tally.add(
    'originalityReports',
    none(
      await ctx.db
        .query('originalityReports')
        .withIndex('by_contribution_and_version', (q) =>
          q.eq('contributionId', id),
        )
        .collect(),
    ),
  );
}

async function applicationImpact(
  ctx: QueryCtx,
  app: Doc<'projectCallApplications'>,
  tally: ImpactTally,
) {
  tally.add(
    'projectCallAttachments',
    (
      await ctx.db
        .query('projectCallAttachments')
        .withIndex('by_application', (q) => q.eq('applicationId', app._id))
        .collect()
    ).map(() => ({ owner: app.userId })),
  );
  tally.add(
    'projectEvaluations',
    (
      await ctx.db
        .query('projectEvaluations')
        .withIndex('by_application', (q) => q.eq('applicationId', app._id))
        .collect()
    ).map((e) => ({ owner: e.evaluatorId })),
  );
}

async function contentImpact(
  ctx: QueryCtx,
  c: Candidate,
  owners: Owners,
): Promise<Impact> {
  const tally = new ImpactTally(owners);
  switch (c.table) {
    case 'publications': {
      const doc = await ctx.db.get(c.id as Id<'publications'>);
      if (doc) await publicationImpact(ctx, doc, tally);
      break;
    }
    case 'tribunePosts':
      await tribunePostImpact(ctx, c.id as Id<'tribunePosts'>, tally);
      break;
    case 'kohopContributions':
      await kohopImpact(ctx, c.id as Id<'kohopContributions'>, tally);
      break;
    case 'projectCalls': {
      const callId = c.id as Id<'projectCalls'>;
      const apps = await ctx.db
        .query('projectCallApplications')
        .withIndex('by_call_and_status', (q) => q.eq('callId', callId))
        .collect();
      tally.add(
        'projectCallApplications',
        apps.map((a) => ({ owner: a.userId })),
      );
      for (const a of apps) await applicationImpact(ctx, a, tally);
      tally.add(
        'projectCallEvaluators',
        (
          await ctx.db
            .query('projectCallEvaluators')
            .withIndex('by_call', (q) => q.eq('callId', callId))
            .collect()
        ).map((e) => ({ owner: e.userId })),
      );
      break;
    }
    case 'projectCallApplications': {
      const doc = await ctx.db.get(c.id as Id<'projectCallApplications'>);
      if (doc) await applicationImpact(ctx, doc, tally);
      break;
    }
    case 'learningPaths': {
      const pathId = c.id as Id<'learningPaths'>;
      const enrollments = await ctx.db
        .query('learningEnrollments')
        .withIndex('by_path_and_user', (q) => q.eq('pathId', pathId))
        .collect();
      tally.add(
        'learningEnrollments',
        enrollments.map((e) => ({ owner: e.userId })),
      );
      for (const e of enrollments) {
        tally.add(
          'learningProgress',
          (
            await ctx.db
              .query('learningProgress')
              .withIndex('by_enrollment', (q) => q.eq('enrollmentId', e._id))
              .collect()
          ).map((r) => ({ owner: r.userId })),
        );
      }
      tally.add(
        'learningPathSteps',
        none(
          await ctx.db
            .query('learningPathSteps')
            .withIndex('by_path_and_order', (q) => q.eq('pathId', pathId))
            .collect(),
        ),
      );
      break;
    }
    case 'contentEvents': {
      const doc = await ctx.db.get(c.id as Id<'contentEvents'>);
      if (!doc) break;
      for (const table of ['eventRegistrations', 'eventReminders'] as const) {
        tally.add(
          table,
          (
            await ctx.db
              .query(table)
              .withIndex('by_event_and_email', (q) =>
                q.eq('eventSlug', doc.slug),
              )
              .collect()
          ).map((r) => ({ email: r.email })),
        );
      }
      // Detached, not deleted: the replays stay online.
      tally.add(
        'contentReplays (detached)',
        none(
          await ctx.db
            .query('contentReplays')
            .withIndex('by_eventId', (q) => q.eq('eventId', doc._id))
            .collect(),
        ),
      );
      break;
    }
    default:
      // No dependent rows (a file at most, for a toolbox resource).
      break;
  }
  return tally.result();
}

// The seed organisation: memberships, follows, revisions and logo uploads go;
// its publications stay, detached.
async function organizationImpact(
  ctx: QueryCtx,
  org: Doc<'organizations'>,
  owners: Owners,
): Promise<Impact> {
  const tally = new ImpactTally(owners);
  const memberships = await ctx.db
    .query('organizationMemberships')
    .withIndex('by_org', (q) => q.eq('orgId', org._id))
    .collect();
  tally.add(
    'organizationMemberships',
    memberships.map((m) => ({ owner: m.userId })),
  );
  for (const m of memberships) {
    tally.add(
      'organizationLogoUploads',
      (
        await ctx.db
          .query('organizationLogoUploads')
          .withIndex('by_uploader', (q) => q.eq('uploadedBy', m.userId))
          .collect()
      )
        .filter((u) => u.orgId === org._id)
        .map((u) => ({ owner: u.uploadedBy })),
    );
  }
  tally.add(
    'organizationRevisions',
    (
      await ctx.db
        .query('organizationRevisions')
        .withIndex('by_org_and_status', (q) => q.eq('orgId', org._id))
        .collect()
    ).map((r) => ({ owner: r.submittedBy })),
  );
  tally.add(
    'orgFollows',
    (
      await ctx.db
        .query('orgFollows')
        .withIndex('by_org', (q) => q.eq('orgId', org._id))
        .collect()
    ).map((f) => ({ owner: f.userId })),
  );
  tally.add(
    'publications (detached)',
    (
      await ctx.db
        .query('publications')
        .withIndex('by_organization_and_status', (q) =>
          q.eq('organizationId', org._id),
        )
        .collect()
    ).map((p) => ({ owner: p.authorUserId })),
  );
  return tally.result();
}

// What the ACCOUNT DELETION of a QA user drags along that is not theirs: the
// comments and reactions under their posts and the reviews of their unpublished
// publications (both erased with the parent). Rows already counted as marked
// content are skipped.
async function accountCrossImpact(
  ctx: QueryCtx,
  userId: Id<'users'>,
  skip: Set<string>,
  owners: Owners,
): Promise<Impact> {
  const tally = new ImpactTally(owners);
  for (const post of await ctx.db
    .query('tribunePosts')
    .withIndex('by_author', (q) => q.eq('authorUserId', userId))
    .collect()) {
    if (!skip.has(post._id)) await tribunePostImpact(ctx, post._id, tally);
  }
  for (const pub of await ctx.db
    .query('publications')
    .withIndex('by_author', (q) => q.eq('authorUserId', userId))
    .collect()) {
    if (!skip.has(pub._id) && pub.status !== 'published') {
      await publicationImpact(ctx, pub, tally);
    }
  }
  return tally.result();
}

// --- Points a human checks before the run -------------------------------------

// The deletion of a QA admin throws LAST_ADMIN when no other active
// administrator remains (accounts.assertNotLastActiveAdmin).
async function nonQaActiveAdminExists(
  ctx: QueryCtx,
  qaIds: Set<Id<'users'>>,
): Promise<boolean> {
  const admins = await ctx.db
    .query('users')
    .withIndex('by_role', (q) => q.eq('role', 'admin'))
    .take(100);
  return admins.some((a) => a.suspendedAt === undefined && !qaIds.has(a._id));
}

// A QA account reviewing a real KOHOP file: the account deletion keeps the
// reviewer row, anonymised, in a file that stays.
async function qaReviewersOnRealDossiers(
  ctx: QueryCtx,
  qaIds: Set<Id<'users'>>,
  selectedIds: Set<string>,
) {
  const out: Array<{ title: string; reviewerEmail: string }> = [];
  for (const userId of qaIds) {
    for (const r of await ctx.db
      .query('kohopReviewers')
      .withIndex('by_user', (q) => q.eq('userId', userId))
      .collect()) {
      if (selectedIds.has(r.contributionId)) continue;
      const file = await ctx.db.get(r.contributionId);
      if (!file || qaIds.has(file.authorUserId)) continue;
      out.push({ title: file.title, reviewerEmail: r.email ?? '' });
    }
  }
  return out;
}

// Published texts of QA accounts WITHOUT a marker: not selected, so the
// account deletion keeps them online, de-attributed.
async function qaPublishedWithoutMarker(
  ctx: QueryCtx,
  qaIds: Set<Id<'users'>>,
) {
  const out: Array<{ table: string; title: string }> = [];
  for (const userId of qaIds) {
    for (const p of await ctx.db
      .query('publications')
      .withIndex('by_author', (q) => q.eq('authorUserId', userId))
      .collect()) {
      if (p.status === 'published' && markedTitle(p.title) === null) {
        out.push({ table: 'publications', title: p.title });
      }
    }
    for (const k of await ctx.db
      .query('kohopContributions')
      .withIndex('by_author', (q) => q.eq('authorUserId', userId))
      .collect()) {
      if (k.stage === 'published' && markedTitle(k.title) === null) {
        out.push({ table: 'kohopContributions', title: k.title });
      }
    }
  }
  return out;
}

const reasonValidator = v.union(
  v.literal('qa-author'),
  v.literal('seed'),
  v.literal('test-marker'),
);

export const inventoryQaData = internalQuery({
  args: {},
  returns: v.object({
    users: v.array(
      v.object({
        email: v.string(),
        found: v.boolean(),
        userId: v.optional(v.id('users')),
        role: v.optional(v.string()),
        deletionInProgress: v.boolean(),
        rows: v.record(v.string(), v.number()),
        // Rows of non-QA accounts the account deletion erases with theirs.
        nonQaRowsAffected: v.number(),
      }),
    ),
    content: v.array(
      v.object({
        table: v.string(),
        id: v.string(),
        title: v.string(),
        reason: reasonValidator,
        authorIsQa: v.boolean(),
        dependents: v.record(v.string(), v.number()),
        nonQaDependents: v.number(),
      }),
    ),
    contentCounts: v.record(v.string(), v.number()),
    keptLookalikes: v.array(v.object({ table: v.string(), title: v.string() })),
    seeds: v.object({
      learningPath: v.boolean(),
      organization: v.boolean(),
      kohopDossiers: v.number(),
      organizationDependents: v.record(v.string(), v.number()),
      organizationNonQaDependents: v.number(),
    }),
    devOtpCodes: v.number(),
    // Every row of a non-QA account the run removes or detaches: dependents
    // of the content, of the seed organisation, and of the QA accounts.
    nonQaRowsAffected: v.number(),
    // False: the deletion of the QA admin would fail (LAST_ADMIN).
    nonQaActiveAdminExists: v.boolean(),
    // Reviewer rows of QA accounts in real KOHOP files: kept, anonymised.
    qaReviewersOnRealDossiers: v.array(
      v.object({ title: v.string(), reviewerEmail: v.string() }),
    ),
    // Published QA texts without a marker: kept online, de-attributed.
    qaPublishedWithoutMarker: v.array(
      v.object({ table: v.string(), title: v.string() }),
    ),
  }),
  handler: async (ctx) => {
    const accounts = await qaUsers(ctx);
    const qaIds = new Set(
      accounts.flatMap((a) => (a.user ? [a.user._id] : [])),
    );
    const owners: Owners = {
      ids: qaIds,
      emails: new Set(QA_PURGE_EMAILS),
    };
    const { selected, lookalikes } = await selectQaContent(ctx, qaIds);
    const selectedIds = new Set(selected.map((c) => c.id));
    let nonQaRowsAffected = 0;
    const users = [];
    for (const { email, user } of accounts) {
      if (!user) {
        const rows: Record<string, number> = {};
        users.push({
          email,
          found: false,
          deletionInProgress: false,
          rows,
          nonQaRowsAffected: 0,
        });
        continue;
      }
      const data = await collectUserData(ctx, user._id, {
        email: user.email ?? null,
      });
      const rows: Record<string, number> = {};
      for (const [key, value] of Object.entries(data)) {
        const n = rowCount(value);
        if (n > 0) rows[key] = n;
      }
      const deletion = await ctx.db
        .query('accountDeletions')
        .withIndex('by_user', (q) => q.eq('userId', user._id))
        .first();
      const cross = await accountCrossImpact(
        ctx,
        user._id,
        selectedIds,
        owners,
      );
      nonQaRowsAffected += cross.nonQa;
      users.push({
        email,
        found: true,
        userId: user._id,
        ...(user.role ? { role: user.role } : {}),
        deletionInProgress: deletion !== null,
        rows,
        nonQaRowsAffected: cross.nonQa,
      });
    }
    const content = [];
    for (const c of selected) {
      const impact = await contentImpact(ctx, c, owners);
      nonQaRowsAffected += impact.nonQa;
      content.push({
        table: c.table,
        id: c.id,
        title: c.title,
        reason: c.reason,
        authorIsQa: !!c.author && qaIds.has(c.author),
        dependents: impact.dependents,
        nonQaDependents: impact.nonQa,
      });
    }
    const contentCounts: Record<string, number> = {};
    for (const c of selected) {
      contentCounts[c.table] = (contentCounts[c.table] ?? 0) + 1;
    }
    const path = await ctx.db
      .query('learningPaths')
      .withIndex('by_slug', (q) => q.eq('slug', QA_PATH_SLUG))
      .unique();
    const org = await ctx.db
      .query('organizations')
      .withIndex('by_slug', (q) => q.eq('slug', QA_ORG_SLUG))
      .unique();
    const orgImpact = org
      ? await organizationImpact(ctx, org, owners)
      : { dependents: {}, nonQa: 0 };
    nonQaRowsAffected += orgImpact.nonQa;
    return {
      users,
      content,
      contentCounts,
      keptLookalikes: lookalikes.map((c) => ({
        table: c.table,
        title: c.title,
      })),
      seeds: {
        learningPath: path !== null,
        organization: org !== null,
        kohopDossiers: (await findQaKohopDossiers(ctx)).length,
        organizationDependents: orgImpact.dependents,
        organizationNonQaDependents: orgImpact.nonQa,
      },
      devOtpCodes: await countDevOtpCodes(ctx),
      nonQaRowsAffected,
      nonQaActiveAdminExists: await nonQaActiveAdminExists(ctx, qaIds),
      qaReviewersOnRealDossiers: await qaReviewersOnRealDossiers(
        ctx,
        qaIds,
        selectedIds,
      ),
      qaPublishedWithoutMarker: await qaPublishedWithoutMarker(ctx, qaIds),
    };
  },
});

// Each table's own cascade, the one its normal deletion path uses.
async function deleteContent(ctx: MutationCtx, c: Candidate) {
  switch (c.table) {
    case 'publications': {
      const doc = await ctx.db.get(c.id as Id<'publications'>);
      if (doc) await deletePublicationCompletely(ctx, doc);
      return;
    }
    case 'tribunePosts': {
      const doc = await ctx.db.get(c.id as Id<'tribunePosts'>);
      if (doc) await deleteTribunePost(ctx, doc);
      return;
    }
    case 'kohopContributions': {
      const doc = await ctx.db.get(c.id as Id<'kohopContributions'>);
      if (doc) {
        await deleteSubordinates(ctx, doc);
        await ctx.db.delete(doc._id);
      }
      return;
    }
    case 'projectCalls': {
      const doc = await ctx.db.get(c.id as Id<'projectCalls'>);
      if (doc) await deleteProjectCallCascade(ctx, doc);
      return;
    }
    case 'projectCallApplications': {
      const doc = await ctx.db.get(c.id as Id<'projectCallApplications'>);
      if (doc) await deleteProjectCallApplicationCascade(ctx, doc);
      return;
    }
    case 'learningPaths': {
      const doc = await ctx.db.get(c.id as Id<'learningPaths'>);
      if (doc) await deleteLearningPathCascade(ctx, doc);
      return;
    }
    case 'toolboxResources': {
      const doc = await ctx.db.get(c.id as Id<'toolboxResources'>);
      if (doc) await deleteToolboxResourceCascade(ctx, doc);
      return;
    }
    case 'contentEvents': {
      const doc = await ctx.db.get(c.id as Id<'contentEvents'>);
      if (doc) await deleteContentEventCascade(ctx, doc);
      return;
    }
    // Nothing hangs off these rows: the back office deletes them the same way.
    case 'projectProposals':
    case 'contentNews':
    case 'contentPress':
    case 'contentReplays': {
      const doc = await ctx.db.get(c.id as Id<typeof c.table>);
      if (doc) await ctx.db.delete(doc._id);
      return;
    }
  }
}

export const purgeQaData = internalMutation({
  args: {
    // A literal, so that a bare `purgeQaData '{}'` fails validation.
    confirm: v.literal('PURGE-QA'),
    dryRun: v.optional(v.boolean()),
    // The ids of the marked rows a NON-QA account wrote ("[TEST]" titles),
    // copied by a human from the inventory. Only these may go: the selection
    // is recomputed at run time, and a real member's "[Test] …" post written
    // after the inventory must never be swept along.
    testMarkerIds: v.array(v.string()),
  },
  returns: v.object({
    dryRun: v.boolean(),
    // In a dry run: what would go. Otherwise: what this batch removed (users:
    // account deletions started; they run on in their own batches).
    content: v.number(),
    users: v.number(),
    devOtpCodes: v.number(),
    // False when a follow-up batch was scheduled (or in a dry run).
    done: v.boolean(),
  }),
  handler: async (ctx, { dryRun, testMarkerIds }) => {
    const accounts = (await qaUsers(ctx)).flatMap((a) =>
      a.user ? [a.user] : [],
    );
    const qaIds = new Set(accounts.map((u) => u._id));
    const { selected } = await selectQaContent(ctx, qaIds);
    // A marked row by a real account that nobody approved: the whole call
    // stops before deleting anything, so the inventory can be read again.
    const approved = new Set(testMarkerIds);
    const unlisted = selected.filter(
      (c) => c.reason === 'test-marker' && !approved.has(c.id),
    );
    if (unlisted.length > 0) {
      throw new ConvexError({
        code: 'UNLISTED_TEST_ROWS',
        message: `UNLISTED_TEST_ROWS: ${unlisted.length} marked row(s) by non-QA accounts are not in testMarkerIds`,
        rows: unlisted.map(({ table, id, title }) => ({ table, id, title })),
      });
    }
    if (dryRun) {
      return {
        dryRun: true,
        content: selected.length,
        users: accounts.length,
        devOtpCodes: await countDevOtpCodes(ctx),
        done: false,
      };
    }
    const report = async (
      counts: { content: number; users: number; devOtpCodes: number },
      done: boolean,
      seeds?: Awaited<ReturnType<typeof purgeQaSeeds>>,
    ) => {
      await recordAudit(ctx, {
        action: AUDIT.QA_DATA_PURGED,
        metadata: { ...counts, ...(seeds ? { seeds } : {}), done },
      });
      if (!done) {
        await ctx.scheduler.runAfter(0, internal.qaSetup.purgeQaData, {
          confirm: 'PURGE-QA',
          testMarkerIds,
        });
      }
      return { dryRun: false, ...counts, done };
    };

    // 1. Content, while its author link still tells QA from real.
    const batch = selected.slice(0, CONTENT_BATCH);
    for (const c of batch) await deleteContent(ctx, c);
    if (selected.length > batch.length) {
      return await report(
        { content: batch.length, users: 0, devOtpCodes: 0 },
        false,
      );
    }
    // 2. The seeds that carry no marked title (the organisation).
    const seeds = await purgeQaSeeds(ctx);
    // 3. Every dev sign-in code.
    const codes = await ctx.db.query('devOtpCodes').take(CODES_BATCH);
    for (const code of codes) await ctx.db.delete(code._id);
    if (codes.length === CODES_BATCH) {
      return await report(
        { content: batch.length, users: 0, devOtpCodes: codes.length },
        false,
        seeds,
      );
    }
    // 4. The accounts, through the GDPR erasure path: suspended at once,
    // then erased module by module in scheduled batches.
    let started = 0;
    for (const user of accounts) {
      const running = await ctx.db
        .query('accountDeletions')
        .withIndex('by_user', (q) => q.eq('userId', user._id))
        .first();
      if (running) continue;
      await startDeletion(ctx, user, 'admin', undefined);
      started++;
    }
    return await report(
      { content: batch.length, users: started, devOtpCodes: codes.length },
      true,
      seeds,
    );
  },
});
