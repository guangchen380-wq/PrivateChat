import { describe, expect, it } from 'vitest';
import { loadConfig } from './env.schema.js';

const validUrl = 'postgresql://user:secret-password@127.0.0.1:5432/db';

describe('loadConfig', () => {
  it('applies defaults when optional variables are missing', () => {
    expect(loadConfig({ DATABASE_URL: validUrl })).toEqual({
      nodeEnv: 'development',
      port: 3000,
      logLevel: 'info',
      databaseUrl: validUrl,
    });
  });

  it('coerces PORT from a string', () => {
    expect(loadConfig({ DATABASE_URL: validUrl, PORT: '8080' }).port).toBe(8080);
  });

  it('rejects a missing DATABASE_URL', () => {
    expect(() => loadConfig({})).toThrow(/DATABASE_URL/);
  });

  it('rejects a non-postgres DATABASE_URL', () => {
    expect(() => loadConfig({ DATABASE_URL: 'mysql://x' })).toThrow(/DATABASE_URL/);
  });

  it('rejects an out-of-range PORT', () => {
    expect(() => loadConfig({ DATABASE_URL: validUrl, PORT: '70000' })).toThrow(/PORT/);
  });

  it('never includes variable values in the error message', () => {
    try {
      loadConfig({ DATABASE_URL: validUrl, PORT: 'not-a-port' });
      expect.unreachable();
    } catch (error) {
      expect(String(error)).not.toContain('secret-password');
    }
  });
});
