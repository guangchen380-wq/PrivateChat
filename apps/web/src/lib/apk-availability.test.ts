import { describe, expect, it } from 'vitest';
import { responseLooksLikeApk } from './apk-availability.js';

function mockResponse(init: { ok: boolean; contentType?: string; contentLength?: string }): Response {
  const headers = new Headers();
  if (init.contentType != null) headers.set('content-type', init.contentType);
  if (init.contentLength != null) headers.set('content-length', init.contentLength);
  return new Response(null, { status: init.ok ? 200 : 404, headers });
}

describe('responseLooksLikeApk', () => {
  it('rejects SPA index.html fallback', () => {
    expect(responseLooksLikeApk(mockResponse({ ok: true, contentType: 'text/html', contentLength: '568' }))).toBe(
      false,
    );
  });

  it('accepts typical APK response', () => {
    expect(
      responseLooksLikeApk(
        mockResponse({
          ok: true,
          contentType: 'application/vnd.android.package-archive',
          contentLength: '1500000',
        }),
      ),
    ).toBe(true);
  });
});