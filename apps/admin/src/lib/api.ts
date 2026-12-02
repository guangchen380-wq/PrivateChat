import { type ApiErrorBody, apiErrorBodySchema } from '@privatechat/shared';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields?: Record<string, string>;

  constructor(status: number, body: ApiErrorBody) {
    super(body.error.message);
    this.status = status;
    this.code = body.error.code;
    this.fields = body.error.fields;
  }
}

export function formatApiError(err: ApiError): string {
  if (err.fields) {
    for (const msg of Object.values(err.fields)) {
      if (msg) return msg;
    }
  }
  return err.message;
}

async function parseError(res: Response): Promise<ApiError> {
  let body: unknown = {};
  try {
    body = await res.json();
  } catch {
    /* 空响应体 */
  }
  const parsed = apiErrorBodySchema.safeParse(body);
  if (parsed.success) return new ApiError(res.status, parsed.data);
  return new ApiError(res.status, {
    error: { code: 'INTERNAL_ERROR' as const, message: res.statusText || '请求失败' },
  });
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  const hasBody = init.body !== undefined && init.body !== null;
  const isForm = typeof FormData !== 'undefined' && init.body instanceof FormData;
  if (hasBody && !isForm && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, {
    ...init,
    credentials: 'include',
    headers,
  });

  if (!res.ok) throw await parseError(res);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export function apiPost<T>(path: string, body?: unknown): Promise<T> {
  return apiFetch(path, {
    method: 'POST',
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

export function apiGet<T>(path: string): Promise<T> {
  return apiFetch(path);
}

export function apiPatch<T>(path: string, body: unknown): Promise<T> {
  return apiFetch(path, { method: 'PATCH', body: JSON.stringify(body) });
}

export function apiPut<T>(path: string, body: unknown): Promise<T> {
  return apiFetch(path, { method: 'PUT', body: JSON.stringify(body) });
}

export function apiDelete(path: string): Promise<void> {
  return apiFetch(path, { method: 'DELETE' });
}

export function apiUpload<T>(path: string, file: File): Promise<T> {
  const form = new FormData();
  form.append('file', file);
  return apiFetch(path, { method: 'POST', body: form });
}
