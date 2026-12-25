// @vitest-environment edge-runtime
import { describe, it, expect, afterEach, vi } from 'vitest';
import { convexTest } from 'convex-test';
import schema from './schema';
import { api, internal } from './_generated/api';
import type { Id } from './_generated/dataModel';

const modules = import.meta.glob([
  './**/*.ts',
  './**/*.js',
  '!./**/*.test.ts',
  '!./**/*.d.ts',
  '!./auth.ts',
  '!./auth.config.ts',
  '!./http.ts',
]);

// KOHOP — the photographs of a text. What each test asks: can the wrong person
// do it (they must not), is the file judged on its BYTES and not on what the
// sender says, and does a refusal leave nothing behind (no row, no blob).

type T = ReturnType<typeof convexTest>;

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

async function account(
  t: T,
  role: 'membre' | 'moderateur',
  email: string,
  extra: { reviewChief?: boolean } = {},
) {
  const id = await t.run((ctx) =>
    ctx.db.insert('users', { role, email, name: email, ...extra }),
  );
  return { id, as: t.withIdentity({ subject: `${id}|s` }) };
}
type Account = Awaited<ReturnType<typeof account>>;

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0];
const SVG = [...'<svg xmlns="http://www.w3.org/2000/svg"/>'].map((c) =>
  c.charCodeAt(0),
);

async function store(t: T, bytes: number[], pad = 0) {
  return await t.run((ctx) =>
    ctx.storage.store(
      new Blob([new Uint8Array([...bytes, ...new Array(pad).fill(1)])]),
    ),
  );
}

const words = (n: number) =>
  Array.from({ length: n }, (_, i) => `mot${i % 7}`).join(' ');
const BODY = `## Introduction\n\n${words(300)}\n\n${words(300)}`;
const STANDFIRST =
  'Un chapô de cent caractères au moins, qui résume la contribution en une ou deux phrases claires et utiles au lecteur.';

async function world() {
  const t = newT();
  await t.run((ctx) =>
    ctx.db.insert('kohopSettings', {
      key: 'default',
      access: 'open',
      pilotOrganizations: [],
      updatedAt: Date.now(),
    }),
  );
  const author = await account(t, 'membre', 'auteur@dt.org');
  const stranger = await account(t, 'membre', 'autre@dt.org');
  const chief = await account(t, 'moderateur', 'chef@dt.org', {
    reviewChief: true,
  });
  const contribution = await author.as.mutation(api.kohop.createDraft, {
    lang: 'fr',
  });
  return { t, author, stranger, chief, contribution };
}

type World = Awaited<ReturnType<typeof world>>;

const META = {
  alt: 'Une place de village au lever du jour',
  credit: 'Photo : A. Martin',
  rightsDeclared: true,
};

async function upload(
  w: World,
  over: Partial<typeof META> & {
    kind?: 'cover' | 'body';
    bytes?: number[];
    as?: Account;
    contributionId?: Id<'kohopContributions'>;
  } = {},
) {
  const storageId = await store(w.t, over.bytes ?? PNG);
  const id = await (over.as ?? w.author).as.action(api.kohopImages.register, {
    contributionId: over.contributionId ?? w.contribution,
    storageId,
    kind: over.kind ?? 'body',
    alt: over.alt ?? META.alt,
    credit: over.credit ?? META.credit,
    rightsDeclared: over.rightsDeclared ?? META.rightsDeclared,
  });
  // The file the image points at now: the first upload may have been stored
  // again under its real type.
  const row = await w.t.run((ctx) => ctx.db.get(id));
  return { id, storageId: row?.storageId ?? storageId };
}

async function save(
  w: World,
  body: string,
  coverImageId?: Id<'kohopImages'>,
  as: Account = w.author,
  contributionId: Id<'kohopContributions'> = w.contribution,
) {
  return await as.as.mutation(api.kohop.saveDraft, {
    contributionId,
    title: 'La participation citoyenne en Afrique de l’Ouest',
    standfirst: STANDFIRST,
    body,
    lang: 'fr',
    fields: ['citizen-participation'],
    keywords: ['participation'],
    coAuthors: [],
    links: [],
    priorWorks: [],
    coverImageId,
  });
}

const blobExists = (t: T, id: Id<'_storage'>) =>
  t.run(async (ctx) => (await ctx.db.system.get(id)) !== null);

describe('Envoi d’une photo', () => {
  it('l’auteur enregistre un PNG : le type vient des octets', async () => {
    const w = await world();
    const { id } = await upload(w);
    const row = await w.t.run((ctx) => ctx.db.get(id));
    expect(row?.contentType).toBe('image/png');
    expect(row?.alt).toBe(META.alt);
    expect(row?.rightsDeclaredAt).toBeTypeOf('number');
    expect(row?.uploadedBy).toBe(w.author.id);
  });

  it('une image envoyée comme text/html est servie avec son vrai type', async () => {
    const w = await world();
    const storageId = await w.t.run((ctx) =>
      ctx.storage.store(new Blob([new Uint8Array(PNG)], { type: 'text/html' })),
    );
    const id = await w.author.as.action(api.kohopImages.register, {
      contributionId: w.contribution,
      storageId,
      kind: 'body',
      alt: META.alt,
      credit: META.credit,
      rightsDeclared: true,
    });
    const row = await w.t.run((ctx) => ctx.db.get(id));
    expect(row?.storageId).not.toBe(storageId);
    expect(await blobExists(w.t, storageId)).toBe(false);
    const servedType = await w.t.run(
      async (ctx) => (await ctx.storage.get(row!.storageId))?.type,
    );
    expect(servedType).toBe('image/png');
  });

  it('refuse un SVG même si l’expéditeur le dit image : le fichier est supprimé', async () => {
    const w = await world();
    const storageId = await store(w.t, SVG);
    await expect(
      w.author.as.action(api.kohopImages.register, {
        contributionId: w.contribution,
        storageId,
        kind: 'body',
        ...META,
      }),
    ).rejects.toThrow('INVALID_FILE');
    expect(await blobExists(w.t, storageId)).toBe(false);
    expect(
      await w.t.run((ctx) => ctx.db.query('kohopImages').collect()),
    ).toEqual([]);
  });

  it('refuse une image de plus de 5 Mo', async () => {
    const w = await world();
    const storageId = await store(w.t, PNG, 5 * 1024 * 1024);
    await expect(
      w.author.as.action(api.kohopImages.register, {
        contributionId: w.contribution,
        storageId,
        kind: 'body',
        ...META,
      }),
    ).rejects.toThrow('FILE_TOO_LARGE');
    expect(await blobExists(w.t, storageId)).toBe(false);
  });

  it.each([
    ['sans texte alternatif', { alt: ' ' }, 'INVALID_IMAGE_ALT'],
    ['sans crédit', { credit: '' }, 'INVALID_IMAGE_CREDIT'],
    [
      'sans déclaration de droits',
      { rightsDeclared: false },
      'RIGHTS_REQUIRED',
    ],
  ])('refuse %s et ne garde pas le fichier', async (_l, patch, code) => {
    const w = await world();
    const storageId = await store(w.t, PNG);
    await expect(
      w.author.as.action(api.kohopImages.register, {
        contributionId: w.contribution,
        storageId,
        kind: 'body',
        ...META,
        ...patch,
      }),
    ).rejects.toThrow(code);
    expect(await blobExists(w.t, storageId)).toBe(false);
  });

  it('un autre membre ne peut pas ajouter une photo à ce texte', async () => {
    const w = await world();
    const storageId = await store(w.t, PNG);
    await expect(
      w.stranger.as.action(api.kohopImages.register, {
        contributionId: w.contribution,
        storageId,
        kind: 'body',
        ...META,
      }),
    ).rejects.toThrow('NOT_FOUND');
    expect(await blobExists(w.t, storageId)).toBe(false);
    await expect(
      w.stranger.as.mutation(api.kohopImages.generateUploadUrl, {
        contributionId: w.contribution,
      }),
    ).rejects.toThrow('NOT_FOUND');
  });

  it('un visiteur sans compte est refusé', async () => {
    const w = await world();
    const storageId = await store(w.t, PNG);
    await expect(
      w.t.action(api.kohopImages.register, {
        contributionId: w.contribution,
        storageId,
        kind: 'body',
        ...META,
      }),
    ).rejects.toThrow();
  });

  it('refuse un fichier ancien : on ne rattache pas le blob public de quelqu’un d’autre', async () => {
    const w = await world();
    const storageId = await store(w.t, PNG);
    vi.useFakeTimers();
    try {
      vi.setSystemTime(Date.now() + 60 * 60 * 1000);
      await expect(
        w.author.as.action(api.kohopImages.register, {
          contributionId: w.contribution,
          storageId,
          kind: 'body',
          ...META,
        }),
      ).rejects.toThrow('INVALID_FILE');
    } finally {
      vi.useRealTimers();
    }
    // The old blob is NOT destroyed by the refusal.
    expect(await blobExists(w.t, storageId)).toBe(true);
  });

  it('refuse l’envoi quand le texte n’est plus modifiable', async () => {
    const w = await world();
    await w.t.run((ctx) =>
      ctx.db.patch(w.contribution, { stage: 'in_review' }),
    );
    await expect(
      w.author.as.mutation(api.kohopImages.generateUploadUrl, {
        contributionId: w.contribution,
      }),
    ).rejects.toThrow('NOT_EDITABLE');
  });

  it('limite à 20 envois par heure', async () => {
    const w = await world();
    for (let i = 0; i < 20; i++) {
      await w.author.as.mutation(api.kohopImages.generateUploadUrl, {
        contributionId: w.contribution,
      });
    }
    await expect(
      w.author.as.mutation(api.kohopImages.generateUploadUrl, {
        contributionId: w.contribution,
      }),
    ).rejects.toThrow();
  });
});

describe('Photos dans la sauvegarde du texte', () => {
  it('accepte une image du texte et une couverture, les garde sur la version', async () => {
    const w = await world();
    const body = await upload(w, { kind: 'body' });
    const cover = await upload(w, { kind: 'cover' });
    await save(w, `${BODY}\n\n![vue](img:${body.id})`, cover.id);
    const version = await w.t.run((ctx) =>
      ctx.db
        .query('kohopVersions')
        .withIndex('by_contribution_and_version', (q) =>
          q.eq('contributionId', w.contribution),
        )
        .first(),
    );
    expect(version?.coverImageId).toBe(cover.id);
    expect(version?.body).toContain(`img:${body.id}`);
  });

  it('refuse l’image d’un autre texte, même si l’on connaît son identifiant', async () => {
    const w = await world();
    const foreignContribution = await w.stranger.as.mutation(
      api.kohop.createDraft,
      { lang: 'fr' },
    );
    const foreign = await upload(w, {
      as: w.stranger,
      contributionId: foreignContribution,
    });
    await expect(
      save(w, `${BODY}\n\n![vue](img:${foreign.id})`),
    ).rejects.toThrow('INVALID_IMAGE');
    await expect(save(w, BODY, foreign.id)).rejects.toThrow('INVALID_IMAGE');
  });

  it('refuse un identifiant qui ne désigne aucune image', async () => {
    const w = await world();
    await expect(
      save(w, `${BODY}\n\n![vue](img:k57a8b9c0d1e2f3a4b5c6d7e8f9a0b1c)`),
    ).rejects.toThrow('INVALID_IMAGE');
  });

  it('une couverture ne peut pas être une image du texte, et inversement', async () => {
    const w = await world();
    const body = await upload(w, { kind: 'body' });
    const cover = await upload(w, { kind: 'cover' });
    await expect(save(w, BODY, body.id)).rejects.toThrow('INVALID_IMAGE');
    await expect(save(w, `${BODY}\n\n![vue](img:${cover.id})`)).rejects.toThrow(
      'INVALID_IMAGE',
    );
  });

  it('refuse plus de six images dans le texte', async () => {
    const w = await world();
    const ids: Id<'kohopImages'>[] = [];
    for (let i = 0; i < 7; i++) ids.push((await upload(w)).id);
    const six = ids
      .slice(0, 6)
      .map((id, i) => `![vue ${i}](img:${id})`)
      .join('\n\n');
    await save(w, `${BODY}\n\n${six}`);
    await expect(
      save(w, `${BODY}\n\n${six}\n\n![vue 7](img:${ids[6]})`),
    ).rejects.toThrow('TOO_MANY_IMAGES');
  });

  it('refuse une image masquée par l’équipe', async () => {
    const w = await world();
    const img = await upload(w);
    await w.chief.as.mutation(api.kohopImages.setHidden, {
      imageId: img.id,
      hidden: true,
      reason: 'Droits contestés par la photographe.',
    });
    await expect(save(w, `${BODY}\n\n![vue](img:${img.id})`)).rejects.toThrow(
      'INVALID_IMAGE',
    );
  });
});

describe('Révision du texte', () => {
  it('la nouvelle version garde la couverture, et refuse l’image d’un autre texte', async () => {
    const w = await world();
    const cover = await upload(w, { kind: 'cover' });
    await save(w, BODY, cover.id);
    await w.t.run((ctx) =>
      ctx.db.patch(w.contribution, {
        stage: 'revision',
        reviewedVersion: 1,
        submittedVersion: 1,
      }),
    );
    const revise = (body: string) =>
      w.author.as.mutation(api.kohopRevision.saveRevision, {
        contributionId: w.contribution,
        title: 'La participation citoyenne en Afrique de l’Ouest',
        standfirst: STANDFIRST,
        body,
        links: [],
      });
    const { version } = await revise(BODY);
    const row = await w.t.run((ctx) =>
      ctx.db
        .query('kohopVersions')
        .withIndex('by_contribution_and_version', (q) =>
          q.eq('contributionId', w.contribution).eq('version', version),
        )
        .unique(),
    );
    expect(version).toBe(2);
    expect(row?.coverImageId).toBe(cover.id);
    // An image id that is not this text's own is refused here too.
    await expect(
      revise(`${BODY}\n\n![vue](img:zzzzzzzzzzzzzzzz)`),
    ).rejects.toThrow(/INVALID_IMAGE/);
  });
});

describe('Lecture avant publication', () => {
  it('l’auteur et le chef de revue lisent ; un autre membre reçoit « introuvable »', async () => {
    const w = await world();
    await upload(w);
    const own = await w.author.as.query(api.kohopImages.forReading, {
      contributionId: w.contribution,
    });
    expect(own).toHaveLength(1);
    expect(own[0].url).toMatch(/^https?:/);
    expect(
      await w.chief.as.query(api.kohopImages.forReading, {
        contributionId: w.contribution,
      }),
    ).toHaveLength(1);
    await expect(
      w.stranger.as.query(api.kohopImages.forReading, {
        contributionId: w.contribution,
      }),
    ).rejects.toThrow('NOT_FOUND');
    await expect(
      w.t.query(api.kohopImages.forReading, {
        contributionId: w.contribution,
      }),
    ).rejects.toThrow();
  });

  it('une image masquée n’a plus d’adresse pour l’auteur, mais le chef la voit encore', async () => {
    const w = await world();
    const img = await upload(w);
    await w.chief.as.mutation(api.kohopImages.setHidden, {
      imageId: img.id,
      hidden: true,
      reason: 'Personne reconnaissable sans accord.',
    });
    const [forAuthor] = await w.author.as.query(api.kohopImages.forReading, {
      contributionId: w.contribution,
    });
    expect(forAuthor).toMatchObject({ hidden: true, url: null });
    const [forChief] = await w.chief.as.query(api.kohopImages.forReading, {
      contributionId: w.contribution,
    });
    expect(forChief.hidden).toBe(true);
    expect(forChief.url).toMatch(/^https?:/);
  });
});

describe('Masquage éditorial', () => {
  it('seul le chef de revue masque, avec un motif, et la trace va dans le journal', async () => {
    const w = await world();
    const img = await upload(w);
    await expect(
      w.author.as.mutation(api.kohopImages.setHidden, {
        imageId: img.id,
        hidden: true,
        reason: 'Je masque ma propre image.',
      }),
    ).rejects.toThrow();
    await expect(
      w.chief.as.mutation(api.kohopImages.setHidden, {
        imageId: img.id,
        hidden: true,
      }),
    ).rejects.toThrow('REASON_REQUIRED');
    expect(
      (await w.t.run((ctx) => ctx.db.get(img.id)))?.hidden,
    ).toBeUndefined();

    await w.chief.as.mutation(api.kohopImages.setHidden, {
      imageId: img.id,
      hidden: true,
      reason: 'Droits contestés par la photographe.',
    });
    const row = await w.t.run((ctx) => ctx.db.get(img.id));
    expect(row?.hidden?.by).toBe(w.chief.id);
    const audit = await w.t.run((ctx) => ctx.db.query('auditLog').collect());
    expect(audit.map((a) => a.action)).toContain('kohop.image_hidden');

    await w.chief.as.mutation(api.kohopImages.setHidden, {
      imageId: img.id,
      hidden: false,
    });
    expect(
      (await w.t.run((ctx) => ctx.db.get(img.id)))?.hidden,
    ).toBeUndefined();
    const after = await w.t.run((ctx) => ctx.db.query('auditLog').collect());
    expect(after.map((a) => a.action)).toContain('kohop.image_shown');
  });
});

describe('Nettoyage des images orphelines', () => {
  const DAY = 24 * 60 * 60 * 1000;

  it('une image masquée perd son fichier au bout d’un jour, la trace reste', async () => {
    const w = await world();
    const img = await upload(w);
    await save(w, `${BODY}\n\n![vue](img:${img.id})`);
    await w.chief.as.mutation(api.kohopImages.setHidden, {
      imageId: img.id,
      hidden: true,
      reason: 'Droits contestés par la photographe.',
    });
    await w.t.run((ctx) =>
      ctx.db.patch(img.id, {
        createdAt: Date.now() - 3 * DAY,
        hidden: {
          reason: 'Droits contestés par la photographe.',
          by: w.chief.id,
          at: Date.now() - 2 * DAY,
        },
      }),
    );
    vi.useFakeTimers();
    try {
      await w.t.mutation(internal.kohopImages.purgeOrphans, {});
      await w.t.finishAllScheduledFunctions(vi.runAllTimers);
    } finally {
      vi.useRealTimers();
    }
    expect(await blobExists(w.t, img.storageId)).toBe(false);
    expect((await w.t.run((ctx) => ctx.db.get(img.id)))?.hidden).toBeDefined();
    // Nothing left to show again.
    await expect(
      w.chief.as.mutation(api.kohopImages.setHidden, {
        imageId: img.id,
        hidden: false,
      }),
    ).rejects.toThrow(/INVALID_IMAGE/);
  });

  it('supprime l’image inutilisée de plus d’un jour, garde les autres', async () => {
    const w = await world();
    const used = await upload(w);
    const unused = await upload(w);
    const fresh = await upload(w);
    await save(w, `${BODY}\n\n![vue](img:${used.id})`);
    // Two of the three are a day and a half old.
    await w.t.run(async (ctx) => {
      await ctx.db.patch(used.id, { createdAt: Date.now() - 1.5 * DAY });
      await ctx.db.patch(unused.id, { createdAt: Date.now() - 1.5 * DAY });
    });

    vi.useFakeTimers();
    try {
      const removed = await w.t.mutation(internal.kohopImages.purgeOrphans, {});
      await w.t.finishAllScheduledFunctions(vi.runAllTimers);
      expect(removed).toBe(1);
    } finally {
      vi.useRealTimers();
    }

    expect(await w.t.run((ctx) => ctx.db.get(unused.id))).toBeNull();
    expect(await blobExists(w.t, unused.storageId)).toBe(false);
    expect(await w.t.run((ctx) => ctx.db.get(used.id))).not.toBeNull();
    expect(await blobExists(w.t, used.storageId)).toBe(true);
    expect(await w.t.run((ctx) => ctx.db.get(fresh.id))).not.toBeNull();
  });

  it('garde une couverture encore utilisée', async () => {
    const w = await world();
    const cover = await upload(w, { kind: 'cover' });
    await save(w, BODY, cover.id);
    await w.t.run((ctx) =>
      ctx.db.patch(cover.id, { createdAt: Date.now() - 2 * DAY }),
    );
    vi.useFakeTimers();
    try {
      expect(await w.t.mutation(internal.kohopImages.purgeOrphans, {})).toBe(0);
      await w.t.finishAllScheduledFunctions(vi.runAllTimers);
    } finally {
      vi.useRealTimers();
    }
    expect(await w.t.run((ctx) => ctx.db.get(cover.id))).not.toBeNull();
  });
});

describe('Page publique', () => {
  async function publish(w: World) {
    await w.t.run((ctx) =>
      ctx.db.patch(w.contribution, {
        stage: 'published',
        slug: 'une-place-de-village',
        publishedAt: Date.now(),
        acceptedVersion: 1,
      }),
    );
  }

  it('avant publication, personne n’y accède par l’adresse publique', async () => {
    const w = await world();
    const img = await upload(w);
    await save(w, `${BODY}\n\n![vue](img:${img.id})`);
    await w.t.run((ctx) =>
      ctx.db.patch(w.contribution, { slug: 'une-place-de-village' }),
    );
    expect(
      await w.t.query(api.kohopPublic.bySlug, { slug: 'une-place-de-village' }),
    ).toBeNull();
  });

  it('publié : la couverture et les images du texte ont une adresse', async () => {
    const w = await world();
    const body = await upload(w, { kind: 'body' });
    const cover = await upload(w, { kind: 'cover' });
    await save(w, `${BODY}\n\n![vue](img:${body.id})`, cover.id);
    await publish(w);
    const page = await w.t.query(api.kohopPublic.bySlug, {
      slug: 'une-place-de-village',
    });
    expect(page?.coverImageId).toBe(cover.id);
    expect(page?.images.map((i) => i.id).sort()).toEqual(
      [body.id, cover.id].sort(),
    );
    expect(page?.images.every((i) => i.url?.startsWith('http'))).toBe(true);
    expect(page?.images.find((i) => i.id === body.id)).toMatchObject({
      alt: META.alt,
      credit: META.credit,
      hidden: false,
    });
  });

  it('une image masquée reste dans la page, sans adresse : son texte alternatif la remplace', async () => {
    const w = await world();
    const img = await upload(w);
    await save(w, `${BODY}\n\n![vue](img:${img.id})`);
    await publish(w);
    await w.chief.as.mutation(api.kohopImages.setHidden, {
      imageId: img.id,
      hidden: true,
      reason: 'Droits contestés par la photographe.',
    });
    const page = await w.t.query(api.kohopPublic.bySlug, {
      slug: 'une-place-de-village',
    });
    expect(page?.body).toContain(`img:${img.id}`);
    expect(page?.images).toEqual([
      expect.objectContaining({ id: img.id, hidden: true, url: null }),
    ]);
  });
});

describe('Lecture par un relecteur', () => {
  async function reviewerOn(
    w: World,
    status: 'invited' | 'accepted' | 'submitted',
  ) {
    const reviewer = await account(w.t, 'membre', `rel-${status}@dt.org`);
    const reviewerId = await w.t.run((ctx) =>
      ctx.db.insert('kohopReviewers', {
        contributionId: w.contribution,
        slot: 'titular',
        source: 'directory',
        name: 'Rémi Relecteur',
        userId: reviewer.id,
        status,
        flags: [],
        remindersSent: 0,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      }),
    );
    await w.t.run((ctx) =>
      ctx.db.patch(w.contribution, { stage: 'in_review', submittedVersion: 1 }),
    );
    return { reviewer, reviewerId };
  }

  it('un relecteur qui a accepté voit les images du texte lu, pas celles d’un autre', async () => {
    const w = await world();
    const named = await upload(w);
    await upload(w); // sent, never put in the text
    await save(w, `${BODY}\n\n![vue](img:${named.id})`);
    const { reviewer, reviewerId } = await reviewerOn(w, 'accepted');
    const seen = await reviewer.as.query(api.kohopImages.forReview, {
      reviewerId,
    });
    expect(seen.map((i) => i.id)).toEqual([named.id]);
    expect(seen[0].url).toMatch(/^https?:/);
  });

  it('avant d’avoir accepté l’invitation, le relecteur ne voit aucune image', async () => {
    const w = await world();
    const named = await upload(w);
    await save(w, `${BODY}\n\n![vue](img:${named.id})`);
    const { reviewer, reviewerId } = await reviewerOn(w, 'invited');
    expect(
      await reviewer.as.query(api.kohopImages.forReview, { reviewerId }),
    ).toEqual([]);
  });

  it('un autre membre, ou un identifiant mal formé, ne voit rien', async () => {
    const w = await world();
    const named = await upload(w);
    await save(w, `${BODY}\n\n![vue](img:${named.id})`);
    const { reviewerId } = await reviewerOn(w, 'accepted');
    expect(
      await w.stranger.as.query(api.kohopImages.forReview, { reviewerId }),
    ).toEqual([]);
    expect(
      await w.stranger.as.query(api.kohopImages.forReview, {
        reviewerId: 'pas-un-identifiant',
      }),
    ).toEqual([]);
  });
});
