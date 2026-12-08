// @vitest-environment edge-runtime
import { describe, it, expect } from 'vitest';
import { convexTest } from 'convex-test';
import schema from './schema';
import { internal } from './_generated/api';
import { loadSource } from './lib/kohopIndexSources';

// QA setup from the CLI on the live backend, where AUTH_DEV_OTP is off and the
// devAdmin helpers refuse to run. These functions only touch QA data (a call
// whose title starts with "qa", content titled "QA-", accounts
// delivered+qa-*@resend.dev) and the AI moderation mode.

const modules = import.meta.glob([
  './**/*.ts',
  './**/*.js',
  '!./**/*.test.ts',
  '!./**/*.d.ts',
  '!./auth.ts',
  '!./auth.config.ts',
  '!./http.ts',
]);

const DAY = 24 * 60 * 60 * 1000;

describe('Mode de la modération IA', () => {
  it('passe en mode assist sans toucher au reste du réglage', async () => {
    const t = convexTest(schema, modules);
    await t.run((ctx) =>
      ctx.db.insert('aiModerationConfig', {
        key: 'default',
        mode: 'off',
        model: 'anthropic/claude-opus-5',
        autoPublishMinConfidence: 80,
        instructions: 'Barème maison',
        eligibleTypes: [],
        analyzeAttachments: true,
        maxAttachmentMb: 6,
        dailyCallCap: 200,
        version: 3,
        updatedAt: 0,
      }),
    );

    const result = await t.mutation(internal.qaSetup.setAiModerationMode, {
      mode: 'assist',
    });

    expect(result).toEqual({ mode: 'assist', previousMode: 'off', version: 4 });

    const row = await t.run((ctx) =>
      ctx.db.query('aiModerationConfig').unique(),
    );
    expect(row).toMatchObject({
      mode: 'assist',
      instructions: 'Barème maison',
      dailyCallCap: 200,
      version: 4,
    });
  });
});

describe('Ouverture d’un appel QA', () => {
  async function seedCall(
    t: ReturnType<typeof convexTest>,
    over: {
      title: string;
      slug: string;
      opensAt: number;
      closesAt: number;
      status?: 'draft' | 'published';
    },
  ) {
    return t.run((ctx) =>
      ctx.db.insert('projectCalls', {
        status: 'published',
        ...over,
        summary: 'Appel créé pendant la recette.',
        timeZone: 'Africa/Dakar',
        fundAmount: 476,
        fundCurrency: 'EUR',
        themes: [],
        languages: ['fr'],
        criteria: [],
        requiredDocuments: [],
        createdAt: 0,
        updatedAt: 0,
      }),
    );
  }

  it('ouvre maintenant un appel QA qui ouvrait plus tard', async () => {
    const t = convexTest(schema, modules);
    const now = Date.now();
    const id = await seedCall(t, {
      title: 'qa-appel test',
      slug: 'qa-appel-test',
      opensAt: now + DAY,
      closesAt: now + 17 * DAY,
    });

    await t.mutation(internal.qaSetup.openQaCallNow, { slug: 'qa-appel-test' });

    const call = await t.run((ctx) => ctx.db.get(id));
    expect(call!.opensAt).toBeLessThanOrEqual(Date.now());
    expect(call!.closesAt).toBe(now + 17 * DAY);
  });

  it('refuse un appel QA encore en brouillon', async () => {
    const t = convexTest(schema, modules);
    const now = Date.now();
    await seedCall(t, {
      title: 'qa-appel brouillon',
      slug: 'qa-appel-brouillon',
      opensAt: now + DAY,
      closesAt: now + 30 * DAY,
      status: 'draft',
    });

    await expect(
      t.mutation(internal.qaSetup.openQaCallNow, {
        slug: 'qa-appel-brouillon',
      }),
    ).rejects.toThrow('NOT_PUBLISHED');
  });

  it('refuse un appel qui n’est pas un appel QA', async () => {
    const t = convexTest(schema, modules);
    const now = Date.now();
    await seedCall(t, {
      title: 'Qatar : fonds participation 2027',
      slug: 'fonds-participation-2027',
      opensAt: now + DAY,
      closesAt: now + 30 * DAY,
    });

    await expect(
      t.mutation(internal.qaSetup.openQaCallNow, {
        slug: 'fonds-participation-2027',
      }),
    ).rejects.toThrow('NOT_QA');
  });
});

describe('Parcours QA', () => {
  it('crée un parcours publié avec des étapes, une seule fois', async () => {
    const t = convexTest(schema, modules);

    const first = await t.mutation(internal.qaSetup.seedQaLearningPath, {});
    const again = await t.mutation(internal.qaSetup.seedQaLearningPath, {});

    expect(again.pathId).toBe(first.pathId);
    const path = await t.run((ctx) => ctx.db.get(first.pathId));
    expect(path).toMatchObject({ status: 'published' });
    expect(path!.title.startsWith('QA-')).toBe(true);
    const steps = await t.run((ctx) =>
      ctx.db
        .query('learningPathSteps')
        .withIndex('by_path_and_order', (q) => q.eq('pathId', first.pathId))
        .collect(),
    );
    expect(steps.length).toBeGreaterThan(0);
  });
});

describe('Organisation QA', () => {
  const OWNER = 'delivered+qa-membre@resend.dev';

  it('crée une organisation active dont le compte QA est propriétaire', async () => {
    const t = convexTest(schema, modules);
    const userId = await t.run((ctx) =>
      ctx.db.insert('users', { email: OWNER, role: 'membre' }),
    );

    const { orgId } = await t.mutation(internal.qaSetup.seedQaOrganization, {
      ownerEmail: OWNER,
    });

    const org = await t.run((ctx) => ctx.db.get(orgId));
    expect(org).toMatchObject({ status: 'active' });
    expect(org!.name.startsWith('QA-')).toBe(true);
    const memberships = await t.run((ctx) =>
      ctx.db
        .query('organizationMemberships')
        .withIndex('by_org', (q) => q.eq('orgId', orgId))
        .collect(),
    );
    expect(memberships).toMatchObject([{ userId, orgRole: 'owner' }]);
  });

  it('ajoute un second compte QA comme propriétaire si l’organisation existe', async () => {
    const t = convexTest(schema, modules);
    const second = 'delivered+qa-membre2@resend.dev';
    await t.run(async (ctx) => {
      await ctx.db.insert('users', { email: OWNER, role: 'membre' });
      await ctx.db.insert('users', { email: second, role: 'membre' });
    });
    const { orgId } = await t.mutation(internal.qaSetup.seedQaOrganization, {
      ownerEmail: OWNER,
    });

    const again = await t.mutation(internal.qaSetup.seedQaOrganization, {
      ownerEmail: second,
    });

    expect(again).toEqual({ orgId, created: false });
    const owners = await t.run((ctx) =>
      ctx.db
        .query('organizationMemberships')
        .withIndex('by_org', (q) => q.eq('orgId', orgId))
        .collect(),
    );
    expect(owners).toHaveLength(2);
  });

  it('refuse un compte QA qui n’a pas le rang membre', async () => {
    const t = convexTest(schema, modules);
    const visitor = 'delivered+qa-visiteur@resend.dev';
    await t.run((ctx) =>
      ctx.db.insert('users', { email: visitor, role: 'visiteur' }),
    );

    await expect(
      t.mutation(internal.qaSetup.seedQaOrganization, { ownerEmail: visitor }),
    ).rejects.toThrow('NOT_MEMBER');
  });

  it('refuse un propriétaire qui n’est pas un compte QA', async () => {
    const t = convexTest(schema, modules);
    await t.run((ctx) =>
      ctx.db.insert('users', { email: 'philippe@example.org', role: 'membre' }),
    );

    await expect(
      t.mutation(internal.qaSetup.seedQaOrganization, {
        ownerEmail: 'philippe@example.org',
      }),
    ).rejects.toThrow('NOT_QA');
  });
});

describe('Purge des données QA', () => {
  it('retire le parcours et l’organisation QA, et rien d’autre', async () => {
    const t = convexTest(schema, modules);
    await t.run((ctx) =>
      ctx.db.insert('users', {
        email: 'delivered+qa-membre@resend.dev',
        role: 'membre',
      }),
    );
    const realOrg = await t.run((ctx) =>
      ctx.db.insert('organizations', {
        name: 'Réseau citoyen',
        slug: 'reseau-citoyen',
        country: 'SN',
        region: 'afrique-ouest',
        languages: ['fr'],
        themes: ['gouvernance'],
        status: 'active',
        createdAt: 0,
      }),
    );
    const { pathId } = await t.mutation(
      internal.qaSetup.seedQaLearningPath,
      {},
    );
    const { orgId } = await t.mutation(internal.qaSetup.seedQaOrganization, {
      ownerEmail: 'delivered+qa-membre@resend.dev',
    });

    const result = await t.mutation(internal.qaSetup.purgeQaSetupData, {});

    expect(result).toEqual({ paths: 1, organizations: 1, kohopDossiers: 0 });
    expect(await t.run((ctx) => ctx.db.get(pathId))).toBeNull();
    expect(await t.run((ctx) => ctx.db.get(orgId))).toBeNull();
    expect(await t.run((ctx) => ctx.db.get(realOrg))).not.toBeNull();
    const memberships = await t.run((ctx) =>
      ctx.db.query('organizationMemberships').collect(),
    );
    expect(memberships).toEqual([]);
  });
});

describe('Purge après la recette MO-09', () => {
  it('passe un logo déjà supprimé et détache les publications du compte', async () => {
    const t = convexTest(schema, modules);
    const ownerId = await t.run((ctx) =>
      ctx.db.insert('users', {
        email: 'delivered+qa-membre@resend.dev',
        role: 'membre',
      }),
    );
    const { orgId } = await t.mutation(internal.qaSetup.seedQaOrganization, {
      ownerEmail: 'delivered+qa-membre@resend.dev',
    });
    const { pathId } = await t.mutation(
      internal.qaSetup.seedQaLearningPath,
      {},
    );
    const pubId = await t.run(async (ctx) => {
      // A revision whose logo the normal flow already deleted on rejection.
      const gone = await ctx.storage.store(new Blob(['logo']));
      await ctx.storage.delete(gone);
      await ctx.db.insert('organizationRevisions', {
        orgId,
        submittedBy: ownerId,
        status: 'rejected',
        fields: {
          name: 'QA-Organisation renommée',
          country: 'FR',
          region: 'europe-ouest',
          languages: ['fr'],
          themes: ['gouvernance'],
          showMembers: false,
        },
        logoFileId: gone,
        submittedAt: 0,
      });
      await ctx.db.insert('learningEnrollments', {
        pathId,
        userId: ownerId,
        enrolledAt: 0,
      });
      return ctx.db.insert('publications', {
        title: 'QA-dépôt de l’organisation',
        slug: 'qa-depot-organisation',
        type: 'note',
        theme: 'transitions',
        region: 'europe',
        languages: ['fr'],
        access: 'open',
        authors: [{ name: 'QA' }],
        year: 2026,
        publishedAt: 0,
        abstract: 'Dépôt de recette.',
        keypoints: [],
        body: [],
        doi: '',
        downloads: 0,
        citations: 0,
        views: 0,
        status: 'pending',
        authorUserId: ownerId,
        organizationId: orgId,
        createdAt: 0,
      });
    });

    await t.mutation(internal.qaSetup.purgeQaSetupData, {});

    const pub = await t.run((ctx) => ctx.db.get(pubId));
    expect(pub!.organizationId).toBeUndefined();
    const left = await t.run(async (ctx) => ({
      revisions: await ctx.db.query('organizationRevisions').collect(),
      enrollments: await ctx.db.query('learningEnrollments').collect(),
    }));
    expect(left).toEqual({ revisions: [], enrollments: [] });
  });
});

describe('Dossier KOHOP QA (CH-02)', () => {
  const AUTHOR = 'delivered+qa-membre@resend.dev';
  const REVIEWER = 'delivered+qa-membre2@resend.dev';

  async function seedAccounts(t: ReturnType<typeof convexTest>) {
    await t.run(async (ctx) => {
      await ctx.db.insert('users', { email: AUTHOR, role: 'membre' });
      await ctx.db.insert('users', { email: REVIEWER, role: 'membre' });
    });
  }

  it('crée un dossier au stade décision avec passages, avis de l’IA et liens, une seule fois', async () => {
    const t = convexTest(schema, modules);
    await seedAccounts(t);

    const first = await t.mutation(internal.qaSetup.seedQaKohopDossier, {
      authorEmail: AUTHOR,
      reviewerEmail: REVIEWER,
    });
    const again = await t.mutation(internal.qaSetup.seedQaKohopDossier, {
      authorEmail: AUTHOR,
      reviewerEmail: REVIEWER,
    });

    expect(again.contributionId).toBe(first.contributionId);
    const dossier = await t.run(async (ctx) => ({
      contribution: await ctx.db.get(first.contributionId),
      reports: await ctx.db
        .query('originalityReports')
        .withIndex('by_contribution_and_version', (q) =>
          q.eq('contributionId', first.contributionId),
        )
        .collect(),
      links: await ctx.db
        .query('kohopLinkChecks')
        .withIndex('by_contribution', (q) =>
          q.eq('contributionId', first.contributionId),
        )
        .collect(),
    }));
    expect(dossier.contribution).toMatchObject({ stage: 'decision' });
    expect(dossier.contribution!.title.startsWith('QA-')).toBe(true);
    const platform = dossier.reports.find((r) => r.scope === 'platform');
    expect(platform!.matches.length).toBeGreaterThan(0);
    expect(platform!.stages!.length).toBe(3);
    expect(dossier.links[0].synthesis).toBeTruthy();
  });

  it('refuse un auteur ou un relecteur qui n’est pas un compte QA', async () => {
    const t = convexTest(schema, modules);
    await seedAccounts(t);
    await t.run((ctx) =>
      ctx.db.insert('users', { email: 'remi@example.org', role: 'membre' }),
    );

    await expect(
      t.mutation(internal.qaSetup.seedQaKohopDossier, {
        authorEmail: AUTHOR,
        reviewerEmail: 'remi@example.org',
      }),
    ).rejects.toThrow('NOT_QA');
  });

  it('est retiré par la purge, avec ses versions, relecteurs et rapports', async () => {
    const t = convexTest(schema, modules);
    await seedAccounts(t);
    await t.mutation(internal.qaSetup.seedQaKohopDossier, {
      authorEmail: AUTHOR,
      reviewerEmail: REVIEWER,
    });

    const result = await t.mutation(internal.qaSetup.purgeQaSetupData, {});

    expect(result).toEqual({ paths: 0, organizations: 0, kohopDossiers: 1 });
    const left = await t.run(async (ctx) => ({
      contributions: await ctx.db.query('kohopContributions').collect(),
      versions: await ctx.db.query('kohopVersions').collect(),
      reviewers: await ctx.db.query('kohopReviewers').collect(),
      links: await ctx.db.query('kohopLinkChecks').collect(),
      reports: await ctx.db.query('originalityReports').collect(),
    }));
    expect(left).toEqual({
      contributions: [],
      versions: [],
      reviewers: [],
      links: [],
      reports: [],
    });
  });
});

describe('Dossier KOHOP QA : garde-fous', () => {
  it('n’entre pas dans la base de comparaison des vrais dossiers', async () => {
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => {
      await ctx.db.insert('users', {
        email: 'delivered+qa-membre@resend.dev',
        role: 'membre',
      });
      await ctx.db.insert('users', {
        email: 'delivered+qa-membre2@resend.dev',
        role: 'membre',
      });
    });
    const { contributionId } = await t.mutation(
      internal.qaSetup.seedQaKohopDossier,
      {
        authorEmail: 'delivered+qa-membre@resend.dev',
        reviewerEmail: 'delivered+qa-membre2@resend.dev',
      },
    );

    const source = await t.run((ctx) =>
      loadSource(ctx, 'kohop', contributionId),
    );

    expect(source).toBeNull();
  });

  it('refuse une adresse QA hors des comptes de la recette, et un même compte des deux côtés', async () => {
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => {
      await ctx.db.insert('users', {
        email: 'delivered+qa-membre@resend.dev',
        role: 'membre',
      });
      await ctx.db.insert('users', {
        email: 'delivered+qa-autre@resend.dev',
        role: 'membre',
      });
    });

    await expect(
      t.mutation(internal.qaSetup.seedQaKohopDossier, {
        authorEmail: 'delivered+qa-autre@resend.dev',
        reviewerEmail: 'delivered+qa-membre@resend.dev',
      }),
    ).rejects.toThrow('NOT_QA');
    await expect(
      t.mutation(internal.qaSetup.seedQaKohopDossier, {
        authorEmail: 'delivered+qa-membre@resend.dev',
        reviewerEmail: 'delivered+qa-membre@resend.dev',
      }),
    ).rejects.toThrow('SAME_ACCOUNT');
  });
});
