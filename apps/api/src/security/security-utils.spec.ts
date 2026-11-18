import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { parseCookies } from '../common/http.js';
import { describeDevice } from './device-type.js';
import { PasswordPolicy } from './password-policy.service.js';
import { decryptSecret, encryptSecret } from './secret-box.js';
import { randomString, sha256Hex } from './tokens.js';

describe('secret box (AES-256-GCM)', () => {
  const key = randomBytes(32);

  it('round-trips and uses a fresh IV each time', () => {
    const secret = randomBytes(20);
    const a = encryptSecret(key, secret);
    const b = encryptSecret(key, secret);
    expect(a.equals(b)).toBe(false);
    expect(decryptSecret(key, a).equals(secret)).toBe(true);
  });

  it('rejects tampered ciphertext and the wrong key', () => {
    const box = encryptSecret(key, randomBytes(20));
    const tampered = Buffer.from(box);
    tampered[tampered.length - 1]! ^= 1;
    expect(() => decryptSecret(key, tampered)).toThrow();
    expect(() => decryptSecret(randomBytes(32), box)).toThrow();
  });
});

describe('parseCookies', () => {
  it('parses cookies and keeps only the first occurrence of a name', () => {
    const cookies = parseCookies('__Host-pc_c=abc; other=1; __Host-pc_c=evil');
    expect(cookies.get('__Host-pc_c')).toBe('abc');
    expect(cookies.get('other')).toBe('1');
  });

  it('tolerates empty and malformed headers', () => {
    expect(parseCookies(undefined).size).toBe(0);
    expect(parseCookies('=x; novalue; a=%E0%A4%A').get('a')).toBe('%E0%A4%A');
  });
});

describe('describeDevice', () => {
  it.each([
    [
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
      'iPhone · Safari',
    ],
    [
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
      'Windows 电脑 · Chrome',
    ],
    [null, '未知设备'],
  ])('describes %s', (ua, expected) => {
    expect(describeDevice(ua)).toBe(expected);
  });
});

describe('tokens', () => {
  it('draws only from the given alphabet', () => {
    expect(randomString('AB', 200)).toMatch(/^[AB]{200}$/);
  });

  it('hashes to 64 hex characters', () => {
    expect(sha256Hex('x')).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('PasswordPolicy', () => {
  const policy = new PasswordPolicy();

  it('loads the common-password list', () => {
    expect(policy.commonPasswordCount).toBeGreaterThan(5000);
  });

  it('rejects common passwords regardless of case', () => {
    expect(policy.check('Password123', { minLength: 10 })).not.toBeNull();
    expect(policy.check('QWERTYUIOP', { minLength: 10 })).not.toBeNull();
  });

  it('rejects passwords containing an identifier', () => {
    expect(
      policy.check('k7wq-ABCD2345-x', { minLength: 10, identifiers: ['ABCD2345'] }),
    ).not.toBeNull();
  });

  it('accepts a reasonable password', () => {
    expect(policy.check('blue-kettle-orbit-73', { minLength: 10 })).toBeNull();
  });
});
