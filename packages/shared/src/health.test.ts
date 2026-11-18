import { describe, expect, it } from 'vitest';
import { healthResponseSchema } from './health.js';

describe('healthResponseSchema', () => {
  it('accepts a healthy response', () => {
    const body = { status: 'ok', database: 'up', timestamp: new Date().toISOString() };
    expect(healthResponseSchema.parse(body)).toEqual(body);
  });

  it('rejects an unknown database state', () => {
    const result = healthResponseSchema.safeParse({
      status: 'ok',
      database: 'maybe',
      timestamp: new Date().toISOString(),
    });
    expect(result.success).toBe(false);
  });
});
