// @vitest-environment edge-runtime
import { describe, it, expect } from 'vitest';
import { convexTest } from 'convex-test';
import schema from './schema';
import { internal } from './_generated/api';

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

    await t.mutation(internal.qaSetup.setAiModerationMode, { mode: 'assist' });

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
    over: { title: string; slug: string; opensAt: number; closesAt: number },
  ) {
    return t.run((ctx) =>
      ctx.db.insert('projectCalls', {
        ...over,
        summary: 'Appel créé pendant la recette.',
        timeZone: 'Africa/Dakar',
        fundAmount: 476,
        fundCurrency: 'EUR',
        themes: [],
        languages: ['fr'],
        criteria: [],
        requiredDocuments: [],
        status: 'published',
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

  it('refuse un appel qui n’est pas un appel QA', async () => {
    const t = convexTest(schema, modules);
    const now = Date.now();
    await seedCall(t, {
      title: 'Fonds participation 2027',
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

    expect(result).toEqual({ paths: 1, organizations: 1 });
    expect(await t.run((ctx) => ctx.db.get(pathId))).toBeNull();
    expect(await t.run((ctx) => ctx.db.get(orgId))).toBeNull();
    expect(await t.run((ctx) => ctx.db.get(realOrg))).not.toBeNull();
    const memberships = await t.run((ctx) =>
      ctx.db.query('organizationMemberships').collect(),
    );
    expect(memberships).toEqual([]);
  });
});
