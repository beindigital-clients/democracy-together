// @vitest-environment edge-runtime
import { afterEach, describe, expect, it, vi } from 'vitest';
import { convexTest, type TestConvex } from 'convex-test';
import schema from './schema';
import { internal } from './_generated/api';
import type { Id } from './_generated/dataModel';

// THE QA CLEAN-UP OF THE LIVE BACKEND (convex/qaSetup.ts): an inventory to
// read first, then a purge that removes exactly what the inventory lists — the
// QA accounts and what they own, content marked "QA-", "[QA" or "[TEST]" by a
// QA account or a QA seed, any "[TEST]" content, and every dev sign-in code.
// Real accounts and their content stay, even under a lookalike title.

const modules = import.meta.glob([
  './**/*.ts',
  './**/*.js',
  '!./**/*.test.ts',
  '!./**/*.d.ts',
  '!./auth.ts',
  '!./auth.config.ts',
  '!./http.ts',
]);

afterEach(() => {
  vi.useRealTimers();
});

type T = TestConvex<typeof schema>;

const qa = (role: string) => `delivered+qa-${role}@resend.dev`;
const REAL_ADMIN = 'presidence@example.org';
const REAL_MEMBER = 'awa@example.org';
const TEST_DEPOSIT = '[TEST] Le budget participatif à l’échelle d’un quartier';

const publication = {
  type: 'note' as const,
  theme: 'gouvernance',
  region: 'afrique' as const,
  languages: ['fr' as const],
  access: 'open' as const,
  authors: [{ name: 'Auteur de test' }],
  year: 2026,
  publishedAt: 0,
  abstract: 'Résumé de test suffisamment long.',
  keypoints: [],
  body: [],
  doi: '',
  downloads: 0,
  citations: 0,
  createdAt: 0,
};

const kohop = {
  stage: 'submitted' as const,
  lang: 'fr' as const,
  fields: [],
  keywords: [],
  coAuthors: [],
  currentVersion: 1,
  submittedVersion: 1,
  licence: 'CC BY 4.0',
  priorWorks: [],
  createdAt: 0,
  updatedAt: 0,
};

type World = {
  qaMember: Id<'users'>;
  qaEditor: Id<'users'>;
  qaAdmin: Id<'users'>;
  qaNew: Id<'users'>;
  realAdmin: Id<'users'>;
  realMember: Id<'users'>;
  realLookalike: Id<'publications'>;
  realStudy: Id<'publications'>;
  qaEvent: Id<'contentEvents'>;
};

async function seedWorld(t: T): Promise<World> {
  await t.mutation(internal.qaSetup.seedQaLearningPath, {});
  return await t.run(async (ctx) => {
    const user = (email: string, role: 'membre' | 'editeur' | 'admin') =>
      ctx.db.insert('users', { email, role });
    const qaMember = await user(qa('membre'), 'membre');
    const qaEditor = await user(qa('editeur'), 'editeur');
    const qaAdmin = await user(qa('admin'), 'admin');
    const qaNew = await user(qa('nouveau'), 'membre');
    const realAdmin = await user(REAL_ADMIN, 'admin');
    const realMember = await user(REAL_MEMBER, 'membre');

    // What the QA member owns.
    await ctx.db.insert('publications', {
      ...publication,
      title: 'QA-Publication de test',
      slug: 'qa-publication-de-test',
      status: 'published',
      authorUserId: qaMember,
    });
    await ctx.db.insert('publications', {
      ...publication,
      title: 'Brouillon du compte de test',
      slug: 'brouillon-test',
      status: 'pending',
      authorUserId: qaMember,
    });
    await ctx.db.insert('tribunePosts', {
      authorUserId: qaMember,
      authorName: 'Compte QA',
      theme: 'gouvernance',
      format: 'court',
      title: 'Billet du compte QA',
      body: 'Un billet de recette.',
      status: 'published',
      commentCount: 0,
      createdAt: 0,
    });
    await ctx.db.insert('authAccounts', {
      userId: qaMember,
      provider: 'password',
      providerAccountId: qa('membre'),
    });
    await ctx.db.insert('notifications', {
      userId: qaMember,
      type: 'x',
      titleKey: 'y',
      read: false,
      createdAt: 0,
    });
    await ctx.db.insert('kohopContributions', {
      ...kohop,
      authorUserId: qaMember,
      title: 'QA-Texte KOHOP',
    });

    // Staff content edited by the QA editor.
    await ctx.db.insert('contentNews', {
      slug: 'qa-actualite',
      title: { fr: 'QA-Actualité de recette' },
      publishedOn: '2026-12-01',
      status: 'published',
      updatedAt: 0,
      updatedBy: qaEditor,
    });
    const qaEvent = await ctx.db.insert('contentEvents', {
      slug: 'qa-evenement',
      type: 'webinaire',
      region: 'en-ligne',
      format: 'en-ligne',
      theme: 'gouvernance',
      langs: ['fr'],
      title: { fr: 'QA-Événement de recette' },
      place: { fr: 'En ligne' },
      startDate: '2027-01-15',
      timezone: 'Europe/Paris',
      startsAt: 0,
      endsAt: 0,
      status: 'published',
      updatedAt: 0,
      updatedBy: qaEditor,
    });
    await ctx.db.insert('eventRegistrations', {
      eventSlug: 'qa-evenement',
      name: 'Inscrit QA',
      email: qa('membre'),
      createdAt: 0,
    });

    // A real member: a lookalike title, a real study, and the KOHOP test
    // deposit made from a real account.
    const realLookalike = await ctx.db.insert('publications', {
      ...publication,
      title: 'QA-Étude réelle sur la qualité de l’air',
      slug: 'qa-etude-reelle',
      status: 'published',
      authorUserId: realMember,
    });
    const realStudy = await ctx.db.insert('publications', {
      ...publication,
      title: 'Vraie étude',
      slug: 'vraie-etude',
      status: 'published',
      authorUserId: realMember,
    });
    await ctx.db.insert('kohopContributions', {
      ...kohop,
      authorUserId: realMember,
      title: TEST_DEPOSIT,
    });

    // Plaintext dev sign-in codes: all must go, whoever they belong to.
    for (const email of [qa('membre'), REAL_MEMBER]) {
      await ctx.db.insert('devOtpCodes', {
        email,
        code: '123456',
        purpose: 'signin',
        createdAt: 0,
      });
    }
    return {
      qaMember,
      qaEditor,
      qaAdmin,
      qaNew,
      realAdmin,
      realMember,
      realLookalike,
      realStudy,
      qaEvent,
    };
  });
}

const userByEmail = (t: T, email: string) =>
  t.run((ctx) =>
    ctx.db
      .query('users')
      .withIndex('email', (q) => q.eq('email', email))
      .first(),
  );

// What a human copies from the inventory: the ids of the marked rows that a
// real account wrote, which the purge may only delete when listed.
async function listedTestRows(t: T) {
  const inv = await t.query(internal.qaSetup.inventoryQaData, {});
  return inv.content
    .filter((c) => c.reason === 'test-marker' && !c.authorIsQa)
    .map((c) => c.id);
}

async function purgeToTheEnd(t: T) {
  const testMarkerIds = await listedTestRows(t);
  vi.useFakeTimers();
  const first = await t.mutation(internal.qaSetup.purgeQaData, {
    confirm: 'PURGE-QA',
    testMarkerIds,
  });
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  return first;
}

describe('Inventaire des données QA', () => {
  it('compte les comptes QA, leurs lignes, le contenu marqué et les codes de connexion', async () => {
    const t = convexTest(schema, modules);
    const w = await seedWorld(t);
    const inv = await t.query(internal.qaSetup.inventoryQaData, {});

    // The ten addresses of the list, found or not; nothing else.
    expect(inv.users.map((u) => u.email).sort()).toEqual(
      [
        'visiteur',
        'ami',
        'membre',
        'membre2',
        'moderateur',
        'chef',
        'editeur',
        'admin',
        'nouveau',
        'adhesion',
      ]
        .map(qa)
        .sort(),
    );
    const member = inv.users.find((u) => u.email === qa('membre'))!;
    expect(member).toMatchObject({ found: true, userId: w.qaMember });
    expect(member.rows.publications).toBe(2);
    expect(member.rows.notifications).toBe(1);
    expect(member.rows.authAccounts).toBe(1);
    expect(inv.users.find((u) => u.email === qa('ami'))!.found).toBe(false);
    expect(inv.users.filter((u) => u.found)).toHaveLength(4);

    const titles = inv.content.map((c) => [c.table, c.title, c.reason]);
    expect(titles).toEqual(
      expect.arrayContaining([
        ['publications', 'QA-Publication de test', 'qa-author'],
        ['kohopContributions', 'QA-Texte KOHOP', 'qa-author'],
        ['kohopContributions', TEST_DEPOSIT, 'test-marker'],
        ['contentNews', 'QA-Actualité de recette', 'qa-author'],
        ['contentEvents', 'QA-Événement de recette', 'qa-author'],
        ['learningPaths', 'QA-Parcours de test', 'seed'],
      ]),
    );
    expect(inv.content).toHaveLength(6);
    // The test deposit of a real account is listed, flagged as such.
    expect(inv.content.find((c) => c.title === TEST_DEPOSIT)!.authorIsQa).toBe(
      false,
    );
    // A lookalike by a real author is shown, and kept.
    expect(inv.keptLookalikes).toEqual([
      {
        table: 'publications',
        title: 'QA-Étude réelle sur la qualité de l’air',
      },
    ]);
    expect(inv.contentCounts).toMatchObject({
      publications: 1,
      kohopContributions: 2,
      contentNews: 1,
      contentEvents: 1,
      learningPaths: 1,
    });
    expect(inv.devOtpCodes).toBe(2);
  });
});

describe('Purge des données QA', () => {
  it('exige la confirmation PURGE-QA', async () => {
    const t = convexTest(schema, modules);
    await seedWorld(t);
    await expect(
      t.mutation(internal.qaSetup.purgeQaData, {
        // @ts-expect-error -- the literal is the safety catch
        confirm: 'oui',
        testMarkerIds: [],
      }),
    ).rejects.toThrow();
    expect(await userByEmail(t, qa('membre'))).not.toBeNull();
  });

  it('à blanc (dryRun), ne supprime rien et annonce ce qui partirait', async () => {
    const t = convexTest(schema, modules);
    await seedWorld(t);
    const before = await t.run(async (ctx) => ({
      users: (await ctx.db.query('users').collect()).length,
      publications: (await ctx.db.query('publications').collect()).length,
      codes: (await ctx.db.query('devOtpCodes').collect()).length,
      audit: (await ctx.db.query('auditLog').collect()).length,
    }));
    const result = await t.mutation(internal.qaSetup.purgeQaData, {
      confirm: 'PURGE-QA',
      dryRun: true,
      testMarkerIds: await listedTestRows(t),
    });
    expect(result).toMatchObject({
      dryRun: true,
      content: 6,
      users: 4,
      devOtpCodes: 2,
      done: false,
    });
    const after = await t.run(async (ctx) => ({
      users: (await ctx.db.query('users').collect()).length,
      publications: (await ctx.db.query('publications').collect()).length,
      codes: (await ctx.db.query('devOtpCodes').collect()).length,
      audit: (await ctx.db.query('auditLog').collect()).length,
    }));
    expect(after).toEqual(before);
  });

  it('retire les comptes QA et leurs lignes, le contenu QA et tous les codes, et rien d’autre', async () => {
    const t = convexTest(schema, modules);
    const w = await seedWorld(t);
    await purgeToTheEnd(t);

    for (const role of ['membre', 'editeur', 'admin', 'nouveau']) {
      expect(await userByEmail(t, qa(role))).toBeNull();
    }
    const left = await t.run(async (ctx) => ({
      publications: (await ctx.db.query('publications').collect()).map(
        (p) => p.title,
      ),
      kohop: (await ctx.db.query('kohopContributions').collect()).map(
        (k) => k.title,
      ),
      tribune: await ctx.db.query('tribunePosts').collect(),
      authAccounts: await ctx.db.query('authAccounts').collect(),
      notifications: await ctx.db.query('notifications').collect(),
      news: await ctx.db.query('contentNews').collect(),
      event: await ctx.db.get(w.qaEvent),
      registrations: await ctx.db.query('eventRegistrations').collect(),
      paths: await ctx.db.query('learningPaths').collect(),
      codes: await ctx.db.query('devOtpCodes').collect(),
      audit: await ctx.db
        .query('auditLog')
        .withIndex('by_action', (q) => q.eq('action', 'qa.data_purged'))
        .collect(),
    }));
    // QA content removed outright, not kept de-attributed.
    expect(left.publications.sort()).toEqual(
      ['QA-Étude réelle sur la qualité de l’air', 'Vraie étude'].sort(),
    );
    expect(left.kohop).toEqual([]);
    expect(left.tribune).toEqual([]);
    expect(left.authAccounts).toEqual([]);
    expect(left.notifications).toEqual([]);
    expect(left.news).toEqual([]);
    expect(left.event).toBeNull();
    expect(left.registrations).toEqual([]);
    expect(left.paths).toEqual([]);
    expect(left.codes).toEqual([]);
    expect(left.audit.length).toBeGreaterThan(0);

    // The real accounts and their content are untouched.
    expect(await userByEmail(t, REAL_ADMIN)).not.toBeNull();
    expect(await userByEmail(t, REAL_MEMBER)).not.toBeNull();
    const kept = await t.run(async (ctx) => [
      await ctx.db.get(w.realLookalike),
      await ctx.db.get(w.realStudy),
    ]);
    for (const p of kept) expect(p?.authorUserId).toBe(w.realMember);

    // Afterwards the inventory is empty.
    const inv = await t.query(internal.qaSetup.inventoryQaData, {});
    expect(inv.users.filter((u) => u.found)).toEqual([]);
    expect(inv.content).toEqual([]);
    expect(inv.devOtpCodes).toBe(0);
  });

  it('reprend par lots quand le contenu QA dépasse un lot', async () => {
    const t = convexTest(schema, modules);
    const w = await seedWorld(t);
    await t.run(async (ctx) => {
      for (let i = 0; i < 45; i++) {
        await ctx.db.insert('publications', {
          ...publication,
          title: `QA-Lot ${i}`,
          slug: `qa-lot-${i}`,
          status: 'published',
          authorUserId: w.qaMember,
        });
      }
    });
    const first = await purgeToTheEnd(t);
    expect(first.done).toBe(false);
    const titles = await t.run(async (ctx) =>
      (await ctx.db.query('publications').collect()).map((p) => p.title),
    );
    expect(titles.sort()).toEqual(
      ['QA-Étude réelle sur la qualité de l’air', 'Vraie étude'].sort(),
    );
  });
});

describe('Purge des données QA : lignes [TEST] de vrais comptes', () => {
  const snapshot = (t: T) =>
    t.run(async (ctx) => ({
      users: (await ctx.db.query('users').collect()).length,
      publications: (await ctx.db.query('publications').collect()).length,
      kohop: (await ctx.db.query('kohopContributions').collect()).length,
      codes: (await ctx.db.query('devOtpCodes').collect()).length,
      audit: (await ctx.db.query('auditLog').collect()).length,
    }));

  it('refuse toute la purge si le dépôt [TEST] d’un vrai compte n’est pas dans la liste', async () => {
    const t = convexTest(schema, modules);
    await seedWorld(t);
    const before = await snapshot(t);
    await expect(
      t.mutation(internal.qaSetup.purgeQaData, {
        confirm: 'PURGE-QA',
        testMarkerIds: [],
      }),
    ).rejects.toThrow(/UNLISTED_TEST_ROWS/);
    expect(await snapshot(t)).toEqual(before);
  });

  it('refuse toute la purge si un vrai compte a écrit un « [Test] » après l’inventaire', async () => {
    const t = convexTest(schema, modules);
    const w = await seedWorld(t);
    const testMarkerIds = await listedTestRows(t);
    await t.run((ctx) =>
      ctx.db.insert('tribunePosts', {
        authorUserId: w.realMember,
        authorName: 'Awa',
        theme: 'gouvernance',
        format: 'court',
        title: '[Test] Mon premier billet',
        body: 'Un vrai billet, mal titré.',
        status: 'published',
        commentCount: 0,
        createdAt: 0,
      }),
    );
    const before = await snapshot(t);
    await expect(
      t.mutation(internal.qaSetup.purgeQaData, {
        confirm: 'PURGE-QA',
        testMarkerIds,
      }),
    ).rejects.toThrow(/UNLISTED_TEST_ROWS/);
    expect(await snapshot(t)).toEqual(before);
    const posts = await t.run((ctx) => ctx.db.query('tribunePosts').collect());
    expect(posts.map((p) => p.title)).toContain('[Test] Mon premier billet');
  });
});

describe('Inventaire des données QA : ce que les cascades emportent', () => {
  it('compte, par élément, les lignes dépendantes et celles de vrais comptes', async () => {
    const t = convexTest(schema, modules);
    const w = await seedWorld(t);
    await t.run(async (ctx) => {
      // A marked QA post: a real member commented and reacted.
      const marked = await ctx.db.insert('tribunePosts', {
        authorUserId: w.qaMember,
        authorName: 'Compte QA',
        theme: 'gouvernance',
        format: 'court',
        title: 'QA-Billet commenté',
        body: 'Billet de recette.',
        status: 'published',
        commentCount: 1,
        createdAt: 0,
      });
      await ctx.db.insert('tribuneComments', {
        postId: marked,
        authorUserId: w.realMember,
        authorName: 'Awa',
        body: 'Un vrai commentaire.',
        status: 'published',
        createdAt: 0,
      });
      await ctx.db.insert('tribuneComments', {
        postId: marked,
        authorUserId: w.qaEditor,
        authorName: 'QA',
        body: 'Commentaire de recette.',
        status: 'published',
        createdAt: 0,
      });
      await ctx.db.insert('tribuneReactions', {
        postId: marked,
        userId: w.realMember,
        createdAt: 0,
      });
      // A real person registered to the QA event.
      await ctx.db.insert('eventRegistrations', {
        eventSlug: 'qa-evenement',
        name: 'Vraie personne',
        email: REAL_MEMBER,
        createdAt: 0,
      });
      // A real member reviewing the QA KOHOP text.
      const dossier = (await ctx.db.query('kohopContributions').collect()).find(
        (k) => k.title === 'QA-Texte KOHOP',
      )!;
      await ctx.db.insert('kohopReviewers', {
        contributionId: dossier._id,
        slot: 'substitute',
        source: 'external',
        name: 'Awa',
        email: REAL_MEMBER,
        userId: w.realMember,
        status: 'declined',
        flags: [],
        remindersSent: 0,
        createdAt: 0,
        updatedAt: 0,
      });
      // The QA member's UNMARKED post, erased by the account deletion: a real
      // reaction goes with it.
      const unmarked = (await ctx.db.query('tribunePosts').collect()).find(
        (p) => p.title === 'Billet du compte QA',
      )!;
      await ctx.db.insert('tribuneReactions', {
        postId: unmarked._id,
        userId: w.realMember,
        createdAt: 0,
      });
    });

    const inv = await t.query(internal.qaSetup.inventoryQaData, {});
    const item = (title: string) => inv.content.find((c) => c.title === title)!;
    expect(item('QA-Billet commenté')).toMatchObject({
      dependents: { tribuneComments: 2, tribuneReactions: 1 },
      nonQaDependents: 2,
    });
    expect(item('QA-Événement de recette')).toMatchObject({
      dependents: { eventRegistrations: 2 },
      nonQaDependents: 1,
    });
    expect(item('QA-Texte KOHOP')).toMatchObject({
      dependents: { kohopReviewers: 1 },
      nonQaDependents: 1,
    });
    expect(item('QA-Publication de test').nonQaDependents).toBe(0);
    const member = inv.users.find((u) => u.email === qa('membre'))!;
    expect(member.nonQaRowsAffected).toBe(1);
    expect(inv.nonQaRowsAffected).toBe(5);
  });
});

describe('Purge des données QA : aucune ligne orpheline', () => {
  it('emporte toutes les lignes dépendantes, même au-delà d’une page de lecture', async () => {
    const t = convexTest(schema, modules);
    const w = await seedWorld(t);
    const MANY = 620;
    await t.run(async (ctx) => {
      for (let i = 0; i < MANY; i++) {
        await ctx.db.insert('eventRegistrations', {
          eventSlug: 'qa-evenement',
          name: `Inscrit ${i}`,
          email: `inscrit-${i}@example.org`,
          createdAt: 0,
        });
      }
      const post = await ctx.db.insert('tribunePosts', {
        authorUserId: w.qaMember,
        authorName: 'Compte QA',
        theme: 'gouvernance',
        format: 'court',
        title: 'QA-Billet très commenté',
        body: 'Billet de recette.',
        status: 'published',
        commentCount: MANY,
        createdAt: 0,
      });
      for (let i = 0; i < MANY; i++) {
        await ctx.db.insert('tribuneComments', {
          postId: post,
          authorUserId: w.qaEditor,
          authorName: 'QA',
          body: `Commentaire ${i}`,
          status: 'published',
          createdAt: 0,
        });
      }
      for (let i = 0; i < 1100; i++) {
        await ctx.db.insert('tribuneReactions', {
          postId: post,
          userId: w.qaEditor,
          createdAt: i,
        });
      }
      const dossier = (await ctx.db.query('kohopContributions').collect()).find(
        (k) => k.title === 'QA-Texte KOHOP',
      )!;
      for (let i = 0; i < 250; i++) {
        await ctx.db.insert('kohopEvents', {
          contributionId: dossier._id,
          kind: 'draft_saved',
          at: i,
        });
      }
    });
    await purgeToTheEnd(t);
    const left = await t.run(async (ctx) => ({
      registrations: (await ctx.db.query('eventRegistrations').collect())
        .length,
      comments: (await ctx.db.query('tribuneComments').collect()).length,
      reactions: (await ctx.db.query('tribuneReactions').collect()).length,
      kohopEvents: (await ctx.db.query('kohopEvents').collect()).length,
    }));
    expect(left).toEqual({
      registrations: 0,
      comments: 0,
      reactions: 0,
      kohopEvents: 0,
    });
  });
});

describe('Inventaire des données QA : points à vérifier avant la purge', () => {
  it('signale l’administrateur restant, les relectures QA de vrais dossiers et les publications QA sans marqueur', async () => {
    const t = convexTest(schema, modules);
    const w = await seedWorld(t);
    await t.run(async (ctx) => {
      const real = await ctx.db.insert('kohopContributions', {
        ...kohop,
        authorUserId: w.realMember,
        title: 'Vrai dossier en relecture',
      });
      await ctx.db.insert('kohopReviewers', {
        contributionId: real,
        slot: 'substitute',
        source: 'external',
        name: 'Compte QA',
        email: qa('membre'),
        userId: w.qaMember,
        status: 'declined',
        flags: [],
        remindersSent: 0,
        createdAt: 0,
        updatedAt: 0,
      });
      await ctx.db.insert('publications', {
        ...publication,
        title: 'Étude publiée sans marqueur',
        slug: 'etude-sans-marqueur',
        status: 'published',
        authorUserId: w.qaMember,
      });
    });
    const inv = await t.query(internal.qaSetup.inventoryQaData, {});
    expect(inv.nonQaActiveAdminExists).toBe(true);
    expect(inv.qaReviewersOnRealDossiers).toEqual([
      { title: 'Vrai dossier en relecture', reviewerEmail: qa('membre') },
    ]);
    expect(inv.qaPublishedWithoutMarker).toEqual([
      { table: 'publications', title: 'Étude publiée sans marqueur' },
    ]);
  });

  it('signale qu’aucun vrai administrateur actif ne reste', async () => {
    const t = convexTest(schema, modules);
    const w = await seedWorld(t);
    await t.run((ctx) => ctx.db.patch(w.realAdmin, { suspendedAt: 1 }));
    const inv = await t.query(internal.qaSetup.inventoryQaData, {});
    expect(inv.nonQaActiveAdminExists).toBe(false);
  });
});
