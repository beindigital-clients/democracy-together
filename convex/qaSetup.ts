import { ConvexError, v } from 'convex/values';
import type { Id } from './_generated/dataModel';
import { internalMutation, type MutationCtx } from './_generated/server';
import { DEFAULT_SETTINGS } from './lib/aiModeration';
import { recordAudit } from './lib/audit';
import { AUDIT } from './lib/auditActions';
import { trackOrganizationStatus } from './lib/counters';
import { countryTerms } from './lib/directory';
import { insertOriginalityDossier } from './lib/kohopDemoDossier';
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
// "qa", content titled "QA-", accounts delivered+qa-*@resend.dev. The one
// exception is the AI moderation mode, a site-wide setting, limited to the
// modes that never publish on their own.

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
const QA_ACCOUNT = /^delivered\+qa-[a-z0-9-]+@resend\.dev$/;
const QA_KOHOP_TITLE = 'QA-Dossier KOHOP de démonstration';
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

async function qaAccount(ctx: MutationCtx, rawEmail: string) {
  const email = normalizeEmail(rawEmail);
  if (!QA_ACCOUNT.test(email)) throw new ConvexError('NOT_QA');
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
async function findQaKohopDossiers(ctx: MutationCtx) {
  const qaUsers = [];
  for (const role of QA_ROLES) {
    const user = await ctx.db
      .query('users')
      .withIndex('email', (q) =>
        q.eq('email', `delivered+qa-${role}@resend.dev`),
      )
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
  handler: async (ctx) => {
    let paths = 0;
    const path = await ctx.db
      .query('learningPaths')
      .withIndex('by_slug', (q) => q.eq('slug', QA_PATH_SLUG))
      .unique();
    if (path) {
      const enrollments = await ctx.db
        .query('learningEnrollments')
        .withIndex('by_path_and_user', (q) => q.eq('pathId', path._id))
        .collect();
      for (const e of enrollments) {
        const progress = await ctx.db
          .query('learningProgress')
          .withIndex('by_enrollment', (q) => q.eq('enrollmentId', e._id))
          .collect();
        for (const p of progress) await ctx.db.delete(p._id);
        await ctx.db.delete(e._id);
      }
      const steps = await ctx.db
        .query('learningPathSteps')
        .withIndex('by_path_and_order', (q) => q.eq('pathId', path._id))
        .collect();
      for (const s of steps) await ctx.db.delete(s._id);
      await ctx.db.delete(path._id);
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
      const id = file._id;
      const byContribution = [
        ...(await ctx.db
          .query('kohopVersions')
          .withIndex('by_contribution_and_version', (q) =>
            q.eq('contributionId', id),
          )
          .collect()),
        ...(await ctx.db
          .query('kohopReviewers')
          .withIndex('by_contribution', (q) => q.eq('contributionId', id))
          .collect()),
        ...(await ctx.db
          .query('kohopReviews')
          .withIndex('by_contribution', (q) => q.eq('contributionId', id))
          .collect()),
        ...(await ctx.db
          .query('kohopDecisions')
          .withIndex('by_contribution', (q) => q.eq('contributionId', id))
          .collect()),
        ...(await ctx.db
          .query('kohopEvents')
          .withIndex('by_contribution', (q) => q.eq('contributionId', id))
          .collect()),
        ...(await ctx.db
          .query('kohopLinkChecks')
          .withIndex('by_contribution', (q) => q.eq('contributionId', id))
          .collect()),
        ...(await ctx.db
          .query('kohopSuggestions')
          .withIndex('by_contribution', (q) => q.eq('contributionId', id))
          .collect()),
        ...(await ctx.db
          .query('originalityReports')
          .withIndex('by_contribution_and_version', (q) =>
            q.eq('contributionId', id),
          )
          .collect()),
      ];
      for (const row of byContribution) await ctx.db.delete(row._id);
      await ctx.db.delete(id);
    }
    return { paths, organizations, kohopDossiers: dossiers.length };
  },
});

async function deleteStorage(ctx: MutationCtx, id: Id<'_storage'>) {
  try {
    await ctx.storage.delete(id);
  } catch {
    // File already deleted by the normal flow: the purge carries on.
  }
}
