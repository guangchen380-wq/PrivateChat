import { ErrorCode } from '@privatechat/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type ApiError, apiFetch } from './api.js';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('apiFetch', () => {
  it('throws ApiError with server body', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 400,
        statusText: 'Bad Request',
        json: () =>
          Promise.resolve({
            error: { code: ErrorCode.VALIDATION_FAILED, message: '参数有误' },
          }),
      }),
    );

    await expect(apiFetch('/api/x')).rejects.toMatchObject({
      status: 400,
      code: ErrorCode.VALIDATION_FAILED,
      message: '参数有误',
    } satisfies Partial<ApiError>);
  });
});
