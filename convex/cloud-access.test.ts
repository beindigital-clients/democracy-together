// @vitest-environment edge-runtime
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { convexTest } from 'convex-test';
import schema from './schema';
import { api } from './_generated/api';
import type { Id } from './_generated/dataModel';
import { CLOUD_LIMITS, type CloudRole } from './lib/cloud';

// CLOUD SPACE — GETTING IN (convex/cloudAccess.ts).
//
// A guest proves they own an address on the list with a six-digit code, and
// receives a session. What these tests pin: an address off the list learns
// nothing (same answer, no code, no e-mail), a wrong code costs an attempt,
// the code and the session token are never stored in the clear, and a removed
// guest is out at once.

const modules = import.meta.glob([
  './**/*.ts',
  './**/*.js',
  '!./**/*.test.ts',
  '!./**/*.d.ts',
  '!./auth.ts',
  '!./auth.config.ts',
  '!./http.ts',
]);

const drains: (() => Promise<void>)[] = [];
function newConvexTest() {
  const t = convexTest(schema, modules);
  drains.push(() => t.finishAllScheduledFunctions(vi.runAllTimers));
  return t;
}
beforeEach(() => {
  // The e-mail goes to the log and the code lands in `devOtpCodes`, the way
  // the site's own sign-in codes do in tests.
  vi.stubEnv('AUTH_DEV_OTP', 'true');
});
afterEach(async () => {
  vi.unstubAllEnvs();
  vi.useFakeTimers();
  try {
    for (const drain of drains.splice(0)) await drain();
  } finally {
    vi.useRealTimers();
  }
});

type T = ReturnType<typeof newConvexTest>;

async function seedGuest(
  t: T,
  email: string,
  role: CloudRole = 'reader',
): Promise<Id<'cloudGuests'>> {
  return await t.run(async (ctx) => {
    const admin = await ctx.db.insert('users', {
      email: `admin-${email}`,
      role: 'admin',
    });
    return await ctx.db.insert('cloudGuests', {
      email,
      role,
      addedBy: admin,
      addedAt: Date.now(),
    });
  });
}

async function devCode(t: T, email: string): Promise<string> {
  const rows = await t.run((ctx) =>
    ctx.db
      .query('devOtpCodes')
      .withIndex('by_email', (q) => q.eq('email', email))
      .collect(),
  );
  const row = rows.filter((r) => r.purpose === 'cloud').at(-1);
  if (!row) throw new Error('no code was issued');
  return row.code;
}

async function signIn(t: T, email: string): Promise<string> {
  await t.mutation(api.cloudAccess.requestCode, { email });
  const code = await devCode(t, email);
  const { token } = await t.action(api.cloudAccess.verifyCode, {
    email,
    code,
  });
  return token;
}

describe('requesting a code', () => {
  it('issues a hashed code for an address on the list', async () => {
    const t = newConvexTest();
    await seedGuest(t, 'guest@example.test');
    const res = await t.mutation(api.cloudAccess.requestCode, {
      email: 'guest@example.test',
    });
    expect(res).toEqual({ ok: true });

    const code = await devCode(t, 'guest@example.test');
    expect(code).toMatch(/^\d{6}$/);
    const rows = await t.run((ctx) => ctx.db.query('cloudCodes').collect());
    expect(rows).toHaveLength(1);
    // The code is not in the row, in any field.
    expect(JSON.stringify(rows[0])).not.toContain(code);
    expect(rows[0].attempts).toBe(0);
  });

  it('normalizes the address (case, spaces)', async () => {
    const t = newConvexTest();
    await seedGuest(t, 'guest@example.test');
    await t.mutation(api.cloudAccess.requestCode, {
      email: '  Guest@Example.TEST ',
    });
    expect(await devCode(t, 'guest@example.test')).toMatch(/^\d{6}$/);
  });

  it('answers the same for an address off the list, and issues nothing', async () => {
    const t = newConvexTest();
    await seedGuest(t, 'guest@example.test');
    const res = await t.mutation(api.cloudAccess.requestCode, {
      email: 'stranger@example.test',
    });
    expect(res).toEqual({ ok: true });
    expect(await t.run((ctx) => ctx.db.query('cloudCodes').collect())).toEqual(
      [],
    );
    expect(await t.run((ctx) => ctx.db.query('devOtpCodes').collect())).toEqual(
      [],
    );
  });

  it('treats a removed guest like a stranger', async () => {
    const t = newConvexTest();
    const id = await seedGuest(t, 'gone@example.test');
    await t.run((ctx) => ctx.db.patch(id, { removedAt: Date.now() }));
    await t.mutation(api.cloudAccess.requestCode, {
      email: 'gone@example.test',
    });
    expect(await t.run((ctx) => ctx.db.query('cloudCodes').collect())).toEqual(
      [],
    );
  });

  it('refuses a malformed address', async () => {
    const t = newConvexTest();
    await expect(
      t.mutation(api.cloudAccess.requestCode, { email: 'not-an-address' }),
    ).rejects.toThrow(/INVALID_EMAIL/);
  });

  it('keeps one live code per address: a new request replaces the old', async () => {
    const t = newConvexTest();
    await seedGuest(t, 'guest@example.test');
    await t.mutation(api.cloudAccess.requestCode, {
      email: 'guest@example.test',
    });
    const first = await devCode(t, 'guest@example.test');
    await t.mutation(api.cloudAccess.requestCode, {
      email: 'guest@example.test',
    });
    const second = await devCode(t, 'guest@example.test');
    expect(
      await t.run((ctx) => ctx.db.query('cloudCodes').collect()),
    ).toHaveLength(1);
    if (first !== second) {
      await expect(
        t.action(api.cloudAccess.verifyCode, {
          email: 'guest@example.test',
          code: first,
        }),
      ).rejects.toThrow(/INVALID_CODE/);
    }
    const { token } = await t.action(api.cloudAccess.verifyCode, {
      email: 'guest@example.test',
      code: second,
    });
    expect(token).toMatch(/^[0-9a-f]{64}$/);
  });

  it('caps requests per address per hour', async () => {
    const t = newConvexTest();
    await seedGuest(t, 'guest@example.test');
    for (let i = 0; i < 5; i++) {
      await t.mutation(api.cloudAccess.requestCode, {
        email: 'guest@example.test',
      });
    }
    await expect(
      t.mutation(api.cloudAccess.requestCode, { email: 'guest@example.test' }),
    ).rejects.toThrow(/RATE_LIMITED/);
  });
});

describe('verifying a code', () => {
  it('opens a session, stores only the token hash, and shows who and what role', async () => {
    const t = newConvexTest();
    await seedGuest(t, 'guest@example.test', 'contributor');
    const token = await signIn(t, 'guest@example.test');

    const sessions = await t.run((ctx) =>
      ctx.db.query('cloudSessions').collect(),
    );
    expect(sessions).toHaveLength(1);
    expect(JSON.stringify(sessions[0])).not.toContain(token);
    expect(sessions[0].expiresAt - sessions[0].createdAt).toBe(
      CLOUD_LIMITS.sessionTtlMs,
    );

    expect(await t.query(api.cloudAccess.me, { token })).toMatchObject({
      email: 'guest@example.test',
      role: 'contributor',
    });
    // The code is spent.
    expect(await t.run((ctx) => ctx.db.query('cloudCodes').collect())).toEqual(
      [],
    );
  });

  it('refuses a wrong code and counts the attempt', async () => {
    const t = newConvexTest();
    await seedGuest(t, 'guest@example.test');
    await t.mutation(api.cloudAccess.requestCode, {
      email: 'guest@example.test',
    });
    const code = await devCode(t, 'guest@example.test');
    const wrong = code === '000000' ? '000001' : '000000';
    await expect(
      t.action(api.cloudAccess.verifyCode, {
        email: 'guest@example.test',
        code: wrong,
      }),
    ).rejects.toThrow(/INVALID_CODE/);
    const rows = await t.run((ctx) => ctx.db.query('cloudCodes').collect());
    expect(rows[0].attempts).toBe(1);
  });

  it('burns the code after too many wrong attempts, even for the right one', async () => {
    const t = newConvexTest();
    await seedGuest(t, 'guest@example.test');
    await t.mutation(api.cloudAccess.requestCode, {
      email: 'guest@example.test',
    });
    const code = await devCode(t, 'guest@example.test');
    const wrong = code === '000000' ? '000001' : '000000';
    for (let i = 0; i < CLOUD_LIMITS.codeMaxAttempts; i++) {
      await expect(
        t.action(api.cloudAccess.verifyCode, {
          email: 'guest@example.test',
          code: wrong,
        }),
      ).rejects.toThrow(/INVALID_CODE/);
    }
    await expect(
      t.action(api.cloudAccess.verifyCode, {
        email: 'guest@example.test',
        code,
      }),
    ).rejects.toThrow(/INVALID_CODE/);
    expect(await t.run((ctx) => ctx.db.query('cloudCodes').collect())).toEqual(
      [],
    );
  });

  it('refuses an expired code', async () => {
    const t = newConvexTest();
    await seedGuest(t, 'guest@example.test');
    await t.mutation(api.cloudAccess.requestCode, {
      email: 'guest@example.test',
    });
    const code = await devCode(t, 'guest@example.test');
    await t.run(async (ctx) => {
      const row = (await ctx.db.query('cloudCodes').first())!;
      await ctx.db.patch(row._id, { expiresAt: Date.now() - 1 });
    });
    await expect(
      t.action(api.cloudAccess.verifyCode, {
        email: 'guest@example.test',
        code,
      }),
    ).rejects.toThrow(/INVALID_CODE/);
  });

  it('gives a stranger and a wrong code the very same error', async () => {
    const t = newConvexTest();
    await seedGuest(t, 'guest@example.test');
    const err = async (email: string) => {
      try {
        await t.action(api.cloudAccess.verifyCode, { email, code: '123456' });
      } catch (e) {
        return (e as { data?: unknown }).data;
      }
      return 'no error';
    };
    expect(await err('stranger@example.test')).toEqual(
      await err('guest@example.test'),
    );
  });

  it('refuses a removed guest even with a valid code', async () => {
    const t = newConvexTest();
    const id = await seedGuest(t, 'guest@example.test');
    await t.mutation(api.cloudAccess.requestCode, {
      email: 'guest@example.test',
    });
    const code = await devCode(t, 'guest@example.test');
    await t.run((ctx) => ctx.db.patch(id, { removedAt: Date.now() }));
    await expect(
      t.action(api.cloudAccess.verifyCode, {
        email: 'guest@example.test',
        code,
      }),
    ).rejects.toThrow(/INVALID_CODE/);
  });
});

describe('the session', () => {
  it('is null for a made-up token', async () => {
    const t = newConvexTest();
    expect(
      await t.query(api.cloudAccess.me, { token: 'f'.repeat(64) }),
    ).toBeNull();
  });

  it('ends at expiry', async () => {
    const t = newConvexTest();
    await seedGuest(t, 'guest@example.test');
    const token = await signIn(t, 'guest@example.test');
    await t.run(async (ctx) => {
      const s = (await ctx.db.query('cloudSessions').first())!;
      await ctx.db.patch(s._id, { expiresAt: Date.now() - 1 });
    });
    expect(await t.query(api.cloudAccess.me, { token })).toBeNull();
  });

  it('ends at sign-out', async () => {
    const t = newConvexTest();
    await seedGuest(t, 'guest@example.test');
    const token = await signIn(t, 'guest@example.test');
    await t.mutation(api.cloudAccess.signOut, { token });
    expect(await t.query(api.cloudAccess.me, { token })).toBeNull();
  });

  it('ends the moment the guest is removed', async () => {
    const t = newConvexTest();
    const id = await seedGuest(t, 'guest@example.test');
    const token = await signIn(t, 'guest@example.test');
    await t.run((ctx) => ctx.db.patch(id, { removedAt: Date.now() }));
    expect(await t.query(api.cloudAccess.me, { token })).toBeNull();
  });

  it('follows a role change at once', async () => {
    const t = newConvexTest();
    const id = await seedGuest(t, 'guest@example.test', 'reader');
    const token = await signIn(t, 'guest@example.test');
    await t.run((ctx) => ctx.db.patch(id, { role: 'manager' }));
    expect(await t.query(api.cloudAccess.me, { token })).toMatchObject({
      role: 'manager',
    });
  });
});

describe('the journal', () => {
  it('records the code request, the sign-in and a failed attempt', async () => {
    const t = newConvexTest();
    await seedGuest(t, 'guest@example.test');
    await t.mutation(api.cloudAccess.requestCode, {
      email: 'guest@example.test',
    });
    const code = await devCode(t, 'guest@example.test');
    await expect(
      t.action(api.cloudAccess.verifyCode, {
        email: 'guest@example.test',
        code: code === '000000' ? '000001' : '000000',
      }),
    ).rejects.toThrow();
    await t.action(api.cloudAccess.verifyCode, {
      email: 'guest@example.test',
      code,
    });
    const lines = await t.run((ctx) => ctx.db.query('cloudJournal').collect());
    expect(lines.map((l) => l.action)).toEqual([
      'code_requested',
      'sign_in_failed',
      'sign_in',
    ]);
    expect(lines.every((l) => l.actorEmail === 'guest@example.test')).toBe(
      true,
    );
  });

  it('writes nothing for a stranger (no way to fill the journal)', async () => {
    const t = newConvexTest();
    await t.mutation(api.cloudAccess.requestCode, {
      email: 'stranger@example.test',
    });
    await expect(
      t.action(api.cloudAccess.verifyCode, {
        email: 'stranger@example.test',
        code: '123456',
      }),
    ).rejects.toThrow();
    expect(
      await t.run((ctx) => ctx.db.query('cloudJournal').collect()),
    ).toEqual([]);
  });
});
