import { describe, expect, it } from 'vitest';
import { apiErrorBodySchema, ErrorCode, errorCodeForStatus } from './errors.js';

describe('errorCodeForStatus', () => {
  it.each([
    [400, ErrorCode.VALIDATION_FAILED],
    [401, ErrorCode.AUTH_REQUIRED],
    [403, ErrorCode.FORBIDDEN],
    [404, ErrorCode.NOT_FOUND],
    [413, ErrorCode.UPLOAD_TOO_LARGE],
    [409, ErrorCode.CONFLICT],
    [429, ErrorCode.RATE_LIMITED],
    [503, ErrorCode.SERVICE_UNAVAILABLE],
    [500, ErrorCode.INTERNAL_ERROR],
    [418, ErrorCode.INTERNAL_ERROR],
  ])('maps HTTP %i to %s', (status, code) => {
    expect(errorCodeForStatus(status)).toBe(code);
  });
});

describe('apiErrorBodySchema', () => {
  it('accepts a well-formed error body', () => {
    const body = { error: { code: 'NOT_FOUND', message: '资源不存在' } };
    expect(apiErrorBodySchema.parse(body)).toEqual(body);
  });

  it('rejects unknown error codes', () => {
    const result = apiErrorBodySchema.safeParse({ error: { code: 'NOPE', message: 'x' } });
    expect(result.success).toBe(false);
  });
});
