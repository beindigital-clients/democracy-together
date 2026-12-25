// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { convexTest } from 'convex-test';
import type { TestConvex } from 'convex-test';
import schema from './schema';
import { api, internal } from './_generated/api';
import { RATE_LIMITS } from './lib/rateLimit';
import { UNKNOWN_ADDRESS_LIMITS } from './otp';

// ACCOUNT ENUMERATION THROUGH THE SIGN-IN CODE (QA SEC-001).
//
// Asking for a sign-in code answered `{ started: true }` for an address with
// an account and threw NO_SELF_SIGNUP for one without, with no cap on the
// second case: anyone calling `auth:signIn` directly could sort a list of
// addresses into "member" and "not a member". The screen already hid it
// (src/app/[locale]/(app)/connexion-otp/page.tsx); the API did not.
//
// Like password-policy.test.ts, this suite LOADS `auth.ts`: what it checks is
// the wiring of the public `signIn` action, through the real library.
const modules = import.meta.glob([
  './**/*.ts',
  './**/*.js',
  '!./**/*.test.ts',
  '!./**/*.d.ts',
  '!./auth.config.ts',
  '!./http.ts',
]);

// SITE_URL: sending a code builds an absolute URL. AUTH_DEV_OTP: the code is
// kept in plain text, where the last test reads it back. JWT_PRIVATE_KEY and
// CONVEX_SITE_URL: a successful sign-in signs a token.
beforeAll(async () => {
  vi.stubEnv('SITE_URL', 'https://exemple.test');
  vi.stubEnv('CONVEX_SITE_URL', 'https://exemple.test');
  vi.stubEnv('AUTH_DEV_OTP', 'true');
  vi.stubEnv('JWT_PRIVATE_KEY', await throwawaySigningKey());
});
afterAll(() => {
  vi.unstubAllEnvs();
});

async function throwawaySigningKey(): Promise<string> {
  const { privateKey } = await crypto.subtle.generateKey(
    {
      name: 'RSASSA-PKCS1-v1_5',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true,
    ['sign', 'verify'],
  );
  const der = new Uint8Array(
    await crypto.subtle.exportKey('pkcs8', privateKey),
  );
  const base64 = btoa(String.fromCharCode(...der));
  return `-----BEGIN PRIVATE KEY-----\n${base64}\n-----END PRIVATE KEY-----`;
}

const MEMBER = 'membre@exemple.test';
const STRANGER = 'inconnu@exemple.test';

type T = TestConvex<typeof schema>;

async function withMember(): Promise<T> {
  const t = convexTest(schema, modules);
  await t.run((ctx) =>
    ctx.db.insert('users', { email: MEMBER, role: 'membre' }),
  );
  return t;
}

const askForCode = (t: T, email: string) =>
  t.action(api.auth.signIn, { provider: 'otp-signin', params: { email } });

describe('Code de connexion — même réponse avec ou sans compte', () => {
  it('une adresse inconnue reçoit la même réponse qu’une adresse connue', async () => {
    const t = await withMember();
    const known = await askForCode(t, MEMBER);
    const unknown = await askForCode(t, STRANGER);
    expect(unknown).toEqual(known);
  });

  it('une adresse inconnue ne crée toujours aucun compte', async () => {
    const t = await withMember();
    await askForCode(t, STRANGER);
    const users = await t.run((ctx) => ctx.db.query('users').collect());
    expect(users.map((u) => u.email)).toEqual([MEMBER]);
    const accounts = await t.run((ctx) =>
      ctx.db.query('authAccounts').collect(),
    );
    expect(accounts.map((a) => a.providerAccountId)).not.toContain(STRANGER);
  });

  it('les demandes pour une adresse inconnue sont plafonnées comme les autres', async () => {
    const t = await withMember();
    const { max } = RATE_LIMITS.otpSend;
    for (let i = 0; i < max; i++) {
      await askForCode(t, MEMBER);
      await askForCode(t, STRANGER);
    }
    // One request past the cap: the same refusal, account or not.
    await expect(askForCode(t, MEMBER)).rejects.toThrow(/RATE_LIMITED/);
    await expect(askForCode(t, STRANGER)).rejects.toThrow(/RATE_LIMITED/);
  });

  it('un membre se connecte toujours avec le code reçu', async () => {
    const t = await withMember();
    await askForCode(t, MEMBER);
    const code = await t.query(internal.otp.latestDevCode, { email: MEMBER });
    expect(code).toMatch(/^\d{6}$/);
    const result = await t.action(api.auth.signIn, {
      provider: 'otp-signin',
      params: { email: MEMBER, code },
    });
    expect(result).toMatchObject({ tokens: { token: expect.any(String) } });
  });

  it('un mauvais code pour une adresse inconnue échoue comme pour une connue', async () => {
    const t = await withMember();
    await askForCode(t, STRANGER);
    await expect(
      t.action(api.auth.signIn, {
        provider: 'otp-signin',
        params: { email: STRANGER, code: '000000' },
      }),
    ).rejects.toThrow(/Could not verify code/);
  });
});

// GROWTH OF `rateLimits` (security review of SEC-001). Charging each unknown
// address on its own counter writes one row per DISTINCT address: a script
// cycling through made-up addresses would grow the table without end. Two
// bounds: a cap on how many unknown addresses get a counter per hour
// (global, and per IP block when the deployment knows it), and an hourly
// purge of the expired `otpSend:` counters.
const sendCounters = (t: T) =>
  t.run(async (ctx) =>
    (await ctx.db.query('rateLimits').collect())
      .map((r) => r.key)
      .filter((k) => k.startsWith('otpSend:')),
  );

describe('Compteurs des adresses inconnues — table bornée', () => {
  it('au-delà du plafond global, une adresse inconnue ne crée plus de compteur, sans changer la réponse', async () => {
    const t = await withMember();
    await t.run((ctx) =>
      ctx.db.insert('rateLimits', {
        key: 'form:otpUnknownAddress',
        count: UNKNOWN_ADDRESS_LIMITS.global.max,
        windowStart: Date.now(),
      }),
    );
    const known = await askForCode(t, MEMBER);
    const unknown = await askForCode(t, STRANGER);
    expect(unknown).toEqual(known);
    expect(await sendCounters(t)).toEqual([`otpSend:${MEMBER}`]);
  });

  it('la purge supprime les compteurs otpSend expirés, et eux seuls', async () => {
    const t = convexTest(schema, modules);
    const now = Date.now();
    const old = now - RATE_LIMITS.otpSend.windowMs - 1;
    await t.run(async (ctx) => {
      await ctx.db.insert('rateLimits', {
        key: 'otpSend:ancien@exemple.test',
        count: 1,
        windowStart: old,
      });
      await ctx.db.insert('rateLimits', {
        key: 'otpSend:recent@exemple.test',
        count: 1,
        windowStart: now,
      });
      await ctx.db.insert('rateLimits', {
        key: 'contact:autre@exemple.test',
        count: 1,
        windowStart: old,
      });
    });
    await t.mutation(internal.otp.purgeExpiredSendCounters, {});
    const keys = await t.run(async (ctx) =>
      (await ctx.db.query('rateLimits').collect()).map((r) => r.key).sort(),
    );
    expect(keys).toEqual([
      'contact:autre@exemple.test',
      'otpSend:recent@exemple.test',
    ]);
  });

  it('la purge est planifiée', async () => {
    const { default: crons } = await import('./crons');
    const jobs = Object.values(
      (crons as unknown as { crons: Record<string, { name: string }> }).crons,
    ).map((j) => j.name);
    expect(jobs.some((n) => /otp.*purgeExpiredSendCounters/.test(n))).toBe(
      true,
    );
  });
});
