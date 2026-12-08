import { internalMutation } from './_generated/server';

// CLOUD SPACE — DEV/TEST ONLY. The cloud doors are rate-limited per address
// block (`cloudAccess`), so a test run replayed many times from one machine
// meets the cap on purpose: that is the protection working. This clears the
// counters between runs. Guarded by `AUTH_DEV_OTP`, like the other dev helpers:
// on a deployment where that variable is unset, it throws.
export const resetAccessLimits = internalMutation({
  args: {},
  handler: async (ctx) => {
    if (process.env.AUTH_DEV_OTP !== 'true') {
      throw new Error('Désactivé (AUTH_DEV_OTP).');
    }
    const prefixes = [
      'ip:cloudAccess:',
      'form:cloudAccess',
      'cloudCodeSend:',
      'cloudCodeVerify:',
      'cloudUpload:',
    ];
    let deleted = 0;
    for await (const row of ctx.db.query('rateLimits')) {
      if (prefixes.some((p) => row.key.startsWith(p))) {
        await ctx.db.delete(row._id);
        deleted++;
      }
    }
    return { deleted };
  },
});
