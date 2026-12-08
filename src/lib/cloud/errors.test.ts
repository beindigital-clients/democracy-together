import { describe, expect, it } from 'vitest';
import {
  GENERIC_ERROR,
  cloudErrorCode,
  cloudErrorMessage,
  isUnauthenticated,
  messageForCode,
} from './errors';

// A ConvexError carries its string code in `data`.
const convexError = (data: unknown) => Object.assign(new Error('x'), { data });

describe('cloudErrorCode', () => {
  it('reads the string code of a ConvexError', () => {
    expect(cloudErrorCode(convexError('NAME_TAKEN'))).toBe('NAME_TAKEN');
  });

  it('returns null for anything that carries no string code', () => {
    expect(cloudErrorCode(new Error('boom'))).toBeNull();
    expect(cloudErrorCode(convexError({ code: 1 }))).toBeNull();
    expect(cloudErrorCode(null)).toBeNull();
    expect(cloudErrorCode('NAME_TAKEN')).toBeNull();
  });
});

describe('messageForCode', () => {
  it.each([
    'INVALID_EMAIL',
    'INVALID_CODE',
    'RATE_LIMITED',
    'UNAUTHENTICATED',
    'FORBIDDEN',
    'NOT_FOUND',
    'NAME_TAKEN',
    'INVALID_NAME',
    'TOO_DEEP',
    'INVALID_MOVE',
    'INVALID_RESTORE',
    'FILE_TOO_LARGE',
    'FILE_EMPTY',
    'FILE_TYPE_NOT_ALLOWED',
    'FILE_CONTENT_MISMATCH',
    'TOO_MANY_VERSIONS',
    'QUOTA',
  ])('has its own sentence for %s', (code) => {
    const message = messageForCode(code);
    expect(message).not.toBe(GENERIC_ERROR);
    // The raw code never reaches the screen.
    expect(message).not.toContain(code);
  });

  it('falls back to the generic sentence for an unknown or missing code', () => {
    expect(messageForCode('SOMETHING_NEW')).toBe(GENERIC_ERROR);
    expect(messageForCode(null)).toBe(GENERIC_ERROR);
  });

  it('does not tell a wrong code from an expired one', () => {
    // INVALID_CODE is the single answer for every failed verification.
    expect(messageForCode('INVALID_CODE')).toBe(
      cloudErrorMessage(convexError('INVALID_CODE')),
    );
  });
});

describe('isUnauthenticated', () => {
  it('is true only for UNAUTHENTICATED', () => {
    expect(isUnauthenticated(convexError('UNAUTHENTICATED'))).toBe(true);
    expect(isUnauthenticated(convexError('FORBIDDEN'))).toBe(false);
    expect(isUnauthenticated(new Error('UNAUTHENTICATED'))).toBe(false);
  });
});
