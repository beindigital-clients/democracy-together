// @vitest-environment edge-runtime
import { afterEach, describe, expect, it, vi } from 'vitest';
import { convexTest, type TestConvex } from 'convex-test';
import schema from './schema';
import { api, internal } from './_generated/api';
import { parseContactsCsv, senderIdentity } from './lib/cercleMailing';
import { findSignatory, signatoryByKey } from './lib/cercleSignatories';
import { cercleInvitationEmail } from './lib/cercleInvitation';
import { DOCUMENT_KINDS } from './lib/cercleDocuments';
import { sendEmailBatch } from './email';

// THE INVITATION TO THE CERCLE: the letter, the "on behalf of" banner, the
// reply mailbox, the answers ("Je rejoins le Cercle" / "Non merci") and, above
// all, THE FOUR DOCUMENTS ATTACHED TO EVERY MESSAGE.
//
// Addresses are Resend's test addresses (`delivered+label@resend.dev`): a real
// run would never reach a person. The provider is a substitute `fetch` that
// records every request, which is what lets us assert who got what, with which
// files.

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
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

type T = TestConvex<typeof schema>;
type Attachment = { filename: string; path: string };
type Sent = {
  endpoint: 'single' | 'batch';
  key: string | null;
  to: string;
  subject: string;
  html: string;
  text: string;
  replyTo: string | undefined;
  headers: Record<string, string> | undefined;
  attachments: Attachment[] | undefined;
};

function fakeProvider(
  plan: Array<'ok' | 'down' | number> = [],
  options: { replyTo?: boolean; identity?: boolean } = {},
) {
  const sent: Sent[] = [];
  vi.stubEnv('AUTH_RESEND_KEY', 're_test');
  vi.stubEnv('AUTH_EMAIL_PROVIDER', 'resend');
  vi.stubEnv('SITE_URL', 'https://dt.test');
  vi.stubEnv('CONVEX_SITE_URL', 'https://api.dt.test');
  vi.stubEnv('NEWSLETTER_BATCH_SIZE', '50');
  // No pause between two single sends: the tests do not wait for the rate.
  vi.stubEnv('EMAIL_SINGLE_SEND_PAUSE_MS', '0');
  if (options.identity !== false) {
    vi.stubEnv('CERCLE_SENDER_NAME', 'Association Fictive');
    vi.stubEnv('CERCLE_SENDER_ADDRESS', '1 rue Imaginaire, 75000 Ville');
  }
  if (options.replyTo !== false) {
    vi.stubEnv('CERCLE_REPLY_TO', 'reponses@association-fictive.test');
  }
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async (
        url: string,
        init: { body: string; headers: Record<string, string> },
      ) => {
        const step = plan.shift() ?? 'ok';
        const endpoint = url.endsWith('/emails/batch') ? 'batch' : 'single';
        const body = JSON.parse(init.body) as
          Record<string, unknown> | Record<string, unknown>[];
        const emails = Array.isArray(body) ? body : [body];
        for (const e of emails) {
          sent.push({
            endpoint,
            key: init.headers['Idempotency-Key'] ?? null,
            to: (e.to as string[])[0],
            subject: e.subject as string,
            html: e.html as string,
            text: e.text as string,
            replyTo: e.reply_to as string | undefined,
            headers: e.headers as Record<string, string> | undefined,
            attachments: e.attachments as Attachment[] | undefined,
          });
        }
        if (step === 'down') throw new TypeError('fetch failed');
        if (typeof step === 'number') {
          return new Response('{"message":"refus"}', { status: step });
        }
        return new Response(
          JSON.stringify(
            endpoint === 'batch'
              ? { data: emails.map((_, i) => ({ id: `id${i}` })) }
              : { id: 'id0' },
          ),
          { status: 200 },
        );
      },
    ),
  );
  return sent;
}

const addr = (label: string) => `delivered+${label}@resend.dev`;

async function admin(t: T) {
  const id = await t.run((ctx) =>
    ctx.db.insert('users', { email: 'president@example.test', role: 'admin' }),
  );
  return t.withIdentity({ subject: `${id}|s` });
}

// The four documents of each language, as an administrator would upload them.
async function uploadDocuments(
  t: T,
  languages: ('fr' | 'en')[] = ['fr', 'en'],
) {
  for (const locale of languages) {
    for (const kind of DOCUMENT_KINDS) {
      const storageId = await t.run((ctx) =>
        ctx.storage.store(
          new Blob([`%PDF-1.4 ${kind} ${locale}`], { type: 'application/pdf' }),
        ),
      );
      await t.mutation(internal.cercleDocuments._registerDocument, {
        kind,
        locale,
        storageId,
        filename: `${kind}-${locale}.pdf`,
      });
    }
  }
}

const TABLE = [
  'prenom;nom;email;langue;signataire',
  `Alice;Martin;${addr('alice')};fr;Philippe Kourilsky`,
  `Bob;Stone;${addr('bob')};en;abdou-samb`,
  `Carlos;Ruiz;${addr('carlos')};es;philippe-kourilsky`,
].join('\n');

async function importTable(t: T, csv = TABLE) {
  const as = await admin(t);
  return await as.mutation(api.cercleMailing.importContacts, {
    csv,
    batch: 'liste-philippe',
  });
}

const contacts = (t: T) =>
  t.run((ctx) => ctx.db.query('cercleContacts').collect());

async function sendAll(t: T) {
  vi.useFakeTimers();
  const as = await admin(t);
  const result = await as.mutation(api.cercleMailing.sendConfirmations, {});
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  return result;
}

const tokenIn = (html: string, page: 'confirmation' | 'desinscription') => {
  const m = new RegExp(`/cercle/${page}\\?token=([0-9a-f]+)`).exec(html);
  if (!m) throw new Error(`no ${page} link in the message`);
  return m[1];
};

describe('Invitation — reading the list', () => {
  it('reads first name, last name and signatory, whatever the spelling of the signatory', () => {
    const parsed = parseContactsCsv(TABLE);
    expect(parsed.invalid).toEqual([]);
    expect(parsed.contacts).toEqual([
      {
        email: addr('alice'),
        locale: 'fr',
        name: 'Alice Martin',
        signer: 'philippe-kourilsky',
        line: 2,
      },
      {
        email: addr('bob'),
        locale: 'en',
        name: 'Bob Stone',
        signer: 'abdou-samb',
        line: 3,
      },
      {
        email: addr('carlos'),
        locale: 'es',
        name: 'Carlos Ruiz',
        signer: 'philippe-kourilsky',
        line: 4,
      },
    ]);
    expect(findSignatory('  ABDOU   Samb ')?.key).toBe('abdou-samb');
    expect(findSignatory('Philippe Kourilský')?.key).toBe('philippe-kourilsky');
  });

  it('a full-name column works, and a name is text, never markup', () => {
    const parsed = parseContactsCsv(
      `Nom,Email\n"<b>Dupont</b>",${addr('x')}\n`,
    );
    // The angle brackets are gone: nothing in it can become a tag.
    expect(parsed.contacts[0].name).toBe('b Dupont /b');
    expect(parsed.contacts[0].signer).toBeUndefined();
  });

  it('refuses a signatory the association does not know, and says which line', () => {
    const parsed = parseContactsCsv(
      `email;signataire\n${addr('a')};Philippe Kourilsky\n${addr('b')};Quelqu'un\n`,
    );
    expect(parsed.contacts).toHaveLength(1);
    expect(parsed.invalid).toEqual([{ line: 3, reason: 'UNKNOWN_SIGNER' }]);
  });
});

describe('Invitation — the message itself', () => {
  const sender = {
    name: 'Association Fictive',
    address: '1 rue Imaginaire',
    placeholder: false,
  };
  const make = (locale: 'fr' | 'en' | 'es') =>
    cercleInvitationEmail({
      locale,
      signatory: signatoryByKey('philippe-kourilsky')!,
      token: 'a'.repeat(32),
      declineToken: 'b'.repeat(32),
      sender,
    });

  it('names who it comes from, offers the two answers, and carries no unsubscribe link', () => {
    vi.stubEnv('SITE_URL', 'https://dt.test');
    const mail = make('fr');
    expect(mail.subject).toBe(
      'Philippe Kourilsky vous invite au Cercle des amis de Democracy Together',
    );
    expect(mail.html).toContain(
      'de la part de <strong>Philippe Kourilsky</strong>',
    );
    expect(mail.html).toContain('Je rejoins le Cercle');
    expect(mail.html).toContain('Non merci');
    expect(mail.html).toContain(
      `https://dt.test/fr/cercle/confirmation?token=${'a'.repeat(32)}`,
    );
    expect(mail.html).toContain(
      `https://dt.test/fr/cercle/desinscription?token=${'b'.repeat(32)}`,
    );
    // An announcement, not a newsletter: no "unsubscribe" link of its own.
    expect(mail.html).not.toMatch(
      /Se désinscrire|Unsubscribe|Ne plus recevoir/i,
    );
    // The sender is the association, with where it is.
    expect(mail.html).toContain('Association Fictive, 1 rue Imaginaire');
    // The sentence that announces the attachments.
    expect(mail.html).toContain('Pièces jointes');
  });

  it('every language other than French reads the English letter', () => {
    const en = make('en');
    const es = make('es');
    expect(es.subject).toBe(en.subject);
    expect(es.html).toContain('on behalf of');
    expect(es.html).toContain('I join the Circle');
    expect(es.html).toContain('/es/cercle/confirmation?token=');
  });

  it('shows no personal address of the signatory anywhere', () => {
    const mail = make('fr');
    expect(mail.html).not.toMatch(/gmail|kourilsky@|mailto:/i);
  });
});

describe('Invitation — the mail adapter sends attachments one message at a time', () => {
  const files = (n: number): Attachment[] =>
    Array.from({ length: n }, (_, i) => ({
      filename: `doc-${i}.pdf`,
      path: `https://files.test/doc-${i}`,
    }));

  it('a message with attachments goes through the single endpoint, with its files and reply-to', async () => {
    const sent = fakeProvider();
    const results = await sendEmailBatch(
      [
        {
          to: addr('a'),
          subject: 'S',
          html: '<p>x</p>',
          replyTo: 'r@association-fictive.test',
          attachments: files(4),
        },
        {
          to: addr('b'),
          subject: 'S',
          html: '<p>x</p>',
          replyTo: 'r@association-fictive.test',
          attachments: files(4),
        },
      ],
      'key-1',
    );
    expect(results.every((r) => r.ok)).toBe(true);
    expect(sent.map((s) => s.endpoint)).toEqual(['single', 'single']);
    expect(sent.map((s) => s.attachments)).toEqual([files(4), files(4)]);
    expect(sent.every((s) => s.replyTo === 'r@association-fictive.test')).toBe(
      true,
    );
    // One key per message, so a retry never doubles a send.
    expect(new Set(sent.map((s) => s.key)).size).toBe(2);
  });

  it('without attachments it still uses the batch endpoint, and carries the reply-to', async () => {
    const sent = fakeProvider();
    await sendEmailBatch(
      [
        { to: addr('a'), subject: 'S', html: '<p>x</p>', replyTo: 'r@x.test' },
        { to: addr('b'), subject: 'S', html: '<p>x</p>' },
      ],
      'key-2',
    );
    expect(sent.map((s) => s.endpoint)).toEqual(['batch', 'batch']);
    expect(sent.map((s) => s.replyTo)).toEqual(['r@x.test', undefined]);
    expect(sent.every((s) => s.attachments === undefined)).toBe(true);
  });

  it('retries a rate-limit answer with the same key, and reports a refusal without retrying', async () => {
    const sent = fakeProvider([429, 'ok', 422]);
    const results = await sendEmailBatch(
      [
        {
          to: addr('a'),
          subject: 'S',
          html: '<p>x</p>',
          attachments: files(1),
        },
        {
          to: addr('b'),
          subject: 'S',
          html: '<p>x</p>',
          attachments: files(1),
        },
      ],
      'key-3',
    );
    expect(results[0].ok).toBe(true);
    expect(results[1]).toMatchObject({ ok: false });
    // First message: 429 then ok, on the same key. Second: refused once.
    expect(sent).toHaveLength(3);
    expect(sent[0].key).toBe(sent[1].key);
    expect(sent[2].to).toBe(addr('b'));
  });

  it('a message that never gets through is reported as failed, never as sent', async () => {
    fakeProvider(['down', 'down', 'down']);
    const [result] = await sendEmailBatch(
      [
        {
          to: addr('a'),
          subject: 'S',
          html: '<p>x</p>',
          attachments: files(1),
        },
      ],
      'key-4',
    );
    expect(result.ok).toBe(false);
  });
});

describe('Invitation — every message leaves with its four documents', () => {
  it('imports the names and signatories, then sends each person their invitation with the files of their language', async () => {
    const t = convexTest(schema, modules);
    const sent = fakeProvider();
    const report = await importTable(t);
    expect(report).toMatchObject({ added: 3, invalid: [] });
    await uploadDocuments(t);

    expect(await sendAll(t)).toEqual({ queued: 1 });

    expect(sent.map((s) => s.to).sort()).toEqual(
      [addr('alice'), addr('bob'), addr('carlos')].sort(),
    );
    // NO message without its attachments: all four, every time.
    expect(sent).toHaveLength(3);
    for (const message of sent) {
      expect(message.endpoint).toBe('single');
      expect(message.attachments).toHaveLength(4);
      expect(message.replyTo).toBe('reponses@association-fictive.test');
      // An announcement: no List-Unsubscribe header, no unsubscribe link.
      expect(message.headers?.['List-Unsubscribe']).toBeUndefined();
      expect(message.html).not.toMatch(/Se désinscrire|Unsubscribe/i);
    }
    const by = (label: string) => sent.find((s) => s.to === addr(label))!;
    expect(by('alice').attachments!.map((a) => a.filename)).toEqual([
      'brochure-fr.pdf',
      'note-fr.pdf',
      'annex1-fr.pdf',
      'annex2-fr.pdf',
    ]);
    expect(by('bob').attachments!.map((a) => a.filename)).toEqual([
      'brochure-en.pdf',
      'note-en.pdf',
      'annex1-en.pdf',
      'annex2-en.pdf',
    ]);
    // Spanish has no letter: the English one, with the English documents.
    expect(by('carlos').attachments!.map((a) => a.filename)).toEqual([
      'brochure-en.pdf',
      'note-en.pdf',
      'annex1-en.pdf',
      'annex2-en.pdf',
    ]);
    // Every file is an address the provider can download from.
    for (const message of sent) {
      for (const a of message.attachments!) {
        expect(a.path).toMatch(/^https?:\/\//);
      }
    }
    // The banner names the signatory of each contact.
    expect(by('alice').html).toContain('Philippe Kourilsky');
    expect(by('bob').html).toContain('Abdou Samb');
    expect(by('alice').subject).toContain('Philippe Kourilsky');
  });

  it('a hundred contacts: a hundred messages, each with its four documents', async () => {
    const t = convexTest(schema, modules);
    const sent = fakeProvider();
    const rows = Array.from(
      { length: 100 },
      (_, i) =>
        `P${i};N${i};${addr(`p${i}`)};${i % 2 ? 'en' : 'fr'};${i % 3 ? 'philippe-kourilsky' : 'abdou-samb'}`,
    );
    await importTable(
      t,
      ['prenom;nom;email;langue;signataire', ...rows].join('\n'),
    );
    await uploadDocuments(t);
    await sendAll(t);
    expect(sent).toHaveLength(100);
    expect(new Set(sent.map((s) => s.to)).size).toBe(100);
    expect(sent.every((s) => s.attachments?.length === 4)).toBe(true);
    expect(sent.every((s) => s.endpoint === 'single')).toBe(true);
  });

  it('refuses to start while a document is missing, and sends nothing', async () => {
    const t = convexTest(schema, modules);
    const sent = fakeProvider();
    await importTable(t);
    // French documents only: Bob and Carlos read the English letter.
    await uploadDocuments(t, ['fr']);
    const as = await admin(t);
    await expect(
      as.mutation(api.cercleMailing.sendConfirmations, {}),
    ).rejects.toThrow(/DOCUMENTS_MISSING/);
    expect(sent).toHaveLength(0);
    const missing = await as.query(api.cercleDocuments.missingDocuments, {});
    expect(missing.map((m) => m.locale)).toEqual(['en', 'en', 'en', 'en']);
  });

  it('only the missing language blocks: a French-only list goes with French documents alone', async () => {
    const t = convexTest(schema, modules);
    const sent = fakeProvider();
    await importTable(
      t,
      `email;langue;signataire\n${addr('a')};fr;philippe-kourilsky\n`,
    );
    await uploadDocuments(t, ['fr']);
    await sendAll(t);
    expect(sent).toHaveLength(1);
    expect(sent[0].attachments).toHaveLength(4);
  });

  it('refuses to start without a mailbox for the replies', async () => {
    const t = convexTest(schema, modules);
    const sent = fakeProvider([], { replyTo: false });
    await importTable(t);
    await uploadDocuments(t);
    const as = await admin(t);
    await expect(
      as.mutation(api.cercleMailing.sendConfirmations, {}),
    ).rejects.toThrow(/REPLY_TO_MISSING/);
    expect(sent).toHaveLength(0);
  });

  it('a document that disappears after the start is not sent without: the message is held back and reported', async () => {
    const t = convexTest(schema, modules);
    const sent = fakeProvider();
    await importTable(
      t,
      `email;langue;signataire\n${addr('a')};fr;philippe-kourilsky\n`,
    );
    await uploadDocuments(t);
    vi.useFakeTimers();
    const as = await admin(t);
    await as.mutation(api.cercleMailing.sendConfirmations, {});
    // Between the click and the wave, someone removes a document.
    await as.mutation(api.cercleDocuments.removeDocument, {
      kind: 'annex2',
      locale: 'fr',
    });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(sent).toHaveLength(0);
    const [c] = await contacts(t);
    expect(c.status).toBe('pending');
    expect(c.confirmError).toBe('DOCUMENTS_MISSING');
  });

  it('a provider refusal on one message does not lose the others, and the refused one is retried', async () => {
    const t = convexTest(schema, modules);
    // First message refused (permanent), the others go through.
    const sent = fakeProvider([422]);
    await importTable(t);
    await uploadDocuments(t);
    await sendAll(t);
    const delivered = new Set(sent.map((s) => s.to));
    expect(delivered.size).toBe(3);
    // The refused one was asked again (within the bound): 4 requests in all.
    expect(sent).toHaveLength(4);
    expect(sent.every((s) => s.attachments?.length === 4)).toBe(true);
  });

  it('contacts without a signatory still get the generic confirmation, without attachments', async () => {
    const t = convexTest(schema, modules);
    const sent = fakeProvider();
    await importTable(t, `email\n${addr('plain')}\n`);
    await sendAll(t);
    expect(sent).toHaveLength(1);
    expect(sent[0].endpoint).toBe('batch');
    expect(sent[0].attachments).toBeUndefined();
  });
});

describe('Invitation — the two answers, and the count', () => {
  it('"Je rejoins le Cercle" confirms the address and leads to the request; "Non merci" ends it for good', async () => {
    const t = convexTest(schema, modules);
    const sent = fakeProvider();
    await importTable(t);
    await uploadDocuments(t);
    await sendAll(t);
    const as = await admin(t);

    const alice = sent.find((s) => s.to === addr('alice'))!;
    const bob = sent.find((s) => s.to === addr('bob'))!;

    // Alice says yes.
    expect(
      await t.mutation(api.cercleMailing.confirm, {
        token: tokenIn(alice.html, 'confirmation'),
      }),
    ).toEqual({ status: 'confirmed', locale: 'fr', invited: true });
    // Bob says no.
    expect(
      await t.mutation(api.cercleMailing.unsubscribe, {
        token: tokenIn(bob.html, 'desinscription'),
      }),
    ).toEqual({ ok: true, found: true });

    const byEmail = Object.fromEntries(
      (await contacts(t)).map((c) => [c.email, c]),
    );
    expect(byEmail[addr('alice')].status).toBe('confirmed');
    expect(byEmail[addr('bob')].status).toBe('unsubscribed');
    expect(byEmail[addr('carlos')].status).toBe('pending');

    // The count, per signatory: Philippe invited Alice (yes) and Carlos (no
    // answer), Abdou invited Bob (no).
    const report = await as.query(api.cercleMailing.invitationReport, {});
    expect(report.signatories).toEqual([
      {
        key: 'philippe-kourilsky',
        name: 'Philippe Kourilsky',
        toSend: 0,
        noAnswer: 1,
        accepted: 1,
        declined: 0,
      },
      {
        key: 'abdou-samb',
        name: 'Abdou Samb',
        toSend: 0,
        noAnswer: 0,
        accepted: 0,
        declined: 1,
      },
    ]);

    // Someone who said no is never written to again by a new import.
    const again = await as.mutation(api.cercleMailing.importContacts, {
      csv: TABLE,
      batch: 'liste-2',
    });
    expect(again).toMatchObject({ added: 0, suppressed: 1, alreadyOnList: 2 });
  });

  it('keeps the name and the signatory of each contact for the president', async () => {
    const t = convexTest(schema, modules);
    await importTable(t);
    const as = await admin(t);
    const list = await as.query(api.cercleMailing.listContacts, {
      status: 'pending',
      paginationOpts: { numItems: 10, cursor: null },
    });
    const alice = list.page.find((c) => c.email === addr('alice'))!;
    expect(alice).toMatchObject({
      name: 'Alice Martin',
      invitedBy: 'philippe-kourilsky',
    });
    const stats = await as.query(api.cercleMailing.stats, {});
    expect(stats.sender.replyTo).toBeNull();
    expect(senderIdentity().placeholder).toBe(true);
  });
});
