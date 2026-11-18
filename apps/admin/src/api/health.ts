import { type HealthResponse, healthResponseSchema } from '@privatechat/shared';

/** 503 也带有合法的健康检查结果（数据库不可用），因此不按状态码判断成败。 */
export async function fetchHealth(signal?: AbortSignal): Promise<HealthResponse> {
  const res = await fetch('/api/health', { signal, credentials: 'same-origin' });
  return healthResponseSchema.parse(await res.json());
}
