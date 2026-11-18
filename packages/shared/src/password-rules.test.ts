import { describe, expect, it } from 'vitest';
import { checkPasswordRules, passwordLength } from './password-rules.js';

describe('checkPasswordRules', () => {
  const customer = { minLength: 10 };

  it('accepts a reasonable password', () => {
    expect(checkPasswordRules('river-lamp-42', customer)).toBeNull();
  });

  it('rejects passwords shorter than the minimum', () => {
    expect(checkPasswordRules('abc123xyz', customer)).toBe('too_short');
    expect(checkPasswordRules('abcdefghijk', { minLength: 12 })).toBe('too_short');
  });

  it('rejects passwords longer than 128 characters', () => {
    expect(checkPasswordRules('ab1-'.repeat(33), customer)).toBe('too_long');
    expect(checkPasswordRules('ab1-'.repeat(32), customer)).toBeNull();
  });

  it('rejects passwords with fewer than 4 distinct characters', () => {
    expect(checkPasswordRules('aaaaaaaaaaaa', customer)).toBe('too_repetitive');
    expect(checkPasswordRules('abcabcabcabc', customer)).toBe('too_repetitive');
    expect(checkPasswordRules('abcdabcdabcd', customer)).toBeNull();
  });

  it('rejects passwords containing an identifier, ignoring case', () => {
    expect(
      checkPasswordRules('my-k7m4x9q2-pass', { minLength: 10, identifiers: ['K7M4X9Q2'] }),
    ).toBe('contains_identifier');
  });

  it('counts emoji as single characters', () => {
    expect(passwordLength('😀😀😀')).toBe(3);
  });
});
