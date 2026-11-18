import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../prisma/prisma.service.js';
import { HealthService } from './health.service.js';

function serviceWith(queryRaw: () => Promise<unknown>): HealthService {
  const prisma = { $queryRaw: queryRaw } as unknown as PrismaService;
  return new HealthService(prisma);
}

describe('HealthService', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('reports ok when the database answers', async () => {
    const result = await serviceWith(() => Promise.resolve([{ '?column?': 1 }])).check();
    expect(result.status).toBe('ok');
    expect(result.database).toBe('up');
  });

  it('reports degraded when the database query fails', async () => {
    const result = await serviceWith(() => Promise.reject(new Error('connection refused'))).check();
    expect(result.status).toBe('degraded');
    expect(result.database).toBe('down');
  });

  it('reports degraded when the database does not answer in time', async () => {
    vi.useFakeTimers();
    const pending = serviceWith(() => new Promise(() => undefined)).check();
    await vi.advanceTimersByTimeAsync(2000);
    const result = await pending;
    expect(result.database).toBe('down');
  });
});
