import { describe, expect, it } from 'vitest';
import { base32Decode, base32Encode, hotp, otpauthUrl, totpStep, verifyTotp } from './totp.js';

/** RFC 6238 附录 B 的 SHA1 密钥 "12345678901234567890"。 */
const RFC_SECRET = Buffer.from('12345678901234567890', 'ascii');

describe('TOTP', () => {
  it.each([
    [59, '94287082'],
    [1111111109, '07081804'],
    [1111111111, '14050471'],
    [1234567890, '89005924'],
    [2000000000, '69279037'],
    [20000000000, '65353130'],
  ])('matches the RFC 6238 test vector at T=%i', (seconds, expected) => {
    expect(hotp(RFC_SECRET, totpStep(new Date(seconds * 1000)), 8)).toBe(expected);
  });

  it('round-trips base32 and decodes the RFC 4648 alphabet', () => {
    expect(base32Encode(RFC_SECRET)).toBe('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
    expect(base32Decode('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ').equals(RFC_SECRET)).toBe(true);
    expect(base32Decode('gezd gnbv gy3tqojq gezdgnbvgy3tqojq==').equals(RFC_SECRET)).toBe(true);
  });

  it('accepts the current code and one step either side, nothing further', () => {
    const now = new Date(1_700_000_000_000);
    const step = totpStep(now);
    for (const offset of [-1, 0, 1]) {
      expect(verifyTotp(RFC_SECRET, hotp(RFC_SECRET, step + offset), now, null)).toBe(
        step + offset,
      );
    }
    expect(verifyTotp(RFC_SECRET, hotp(RFC_SECRET, step + 2), now, null)).toBeNull();
    expect(verifyTotp(RFC_SECRET, hotp(RFC_SECRET, step - 2), now, null)).toBeNull();
  });

  it('rejects a code whose step was already used (replay)', () => {
    const now = new Date(1_700_000_000_000);
    const step = totpStep(now);
    const code = hotp(RFC_SECRET, step);
    expect(verifyTotp(RFC_SECRET, code, now, step)).toBeNull();
    expect(verifyTotp(RFC_SECRET, code, now, step - 1)).toBe(step);
  });

  it('rejects malformed codes', () => {
    const now = new Date(1_700_000_000_000);
    for (const code of ['', '12345', '1234567', 'abcdef', '12 345']) {
      expect(verifyTotp(RFC_SECRET, code, now, null)).toBeNull();
    }
  });

  it('builds an otpauth URL with encoded labels', () => {
    const url = new URL(otpauthUrl('PrivateChat', 'ops admin', RFC_SECRET));
    expect(url.protocol).toBe('otpauth:');
    expect(url.searchParams.get('secret')).toBe(base32Encode(RFC_SECRET));
    expect(url.searchParams.get('issuer')).toBe('PrivateChat');
    expect(decodeURIComponent(url.pathname)).toContain('PrivateChat:ops admin');
  });
});
