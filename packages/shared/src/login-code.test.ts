import { describe, expect, it } from 'vitest';
import {
  isValidLoginCode,
  LOGIN_CODE_ALPHABET,
  loginCodeBody,
  normalizeLoginCode,
} from './login-code.js';

describe('login code alphabet', () => {
  it('has 31 characters without easily confused ones', () => {
    expect(LOGIN_CODE_ALPHABET).toHaveLength(31);
    for (const confusing of ['0', 'O', '1', 'I', 'L']) {
      expect(LOGIN_CODE_ALPHABET).not.toContain(confusing);
    }
    expect(new Set(LOGIN_CODE_ALPHABET).size).toBe(31);
  });
});

describe('normalizeLoginCode (ACC-12)', () => {
  it.each([
    ['PC-K7M4X9Q2', 'PC-K7M4X9Q2'],
    ['pc-k7m4x9q2', 'PC-K7M4X9Q2'],
    ['  PC-K7M4X9Q2  ', 'PC-K7M4X9Q2'],
    ['k7m4x9q2', 'PC-K7M4X9Q2'],
    ['K7M4 X9Q2', 'PC-K7M4X9Q2'],
    ['pc- k7m4 x9q2', 'PC-K7M4X9Q2'],
  ])('normalizes %j to %s', (input, expected) => {
    expect(normalizeLoginCode(input)).toBe(expected);
  });
});

describe('isValidLoginCode', () => {
  it('accepts a well-formed code', () => {
    expect(isValidLoginCode('PC-K7M4X9Q2')).toBe(true);
  });

  it.each([
    'PC-K7M4X9Q',
    'PC-K7M4X9Q22',
    'PC-K7M4X9Q0',
    'PC-K7M4X9QO',
    'PC-k7m4x9q2',
    'K7M4X9Q2',
    '',
  ])('rejects %j', (code) => {
    expect(isValidLoginCode(code)).toBe(false);
  });
});

describe('loginCodeBody', () => {
  it('strips the prefix', () => {
    expect(loginCodeBody('PC-K7M4X9Q2')).toBe('K7M4X9Q2');
  });
});
