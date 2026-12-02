import { describe, expect, it } from 'vitest';
import { loadConfig } from './env.schema.js';

const validUrl = 'postgresql://user:secret-password@127.0.0.1:5432/db';
const key = Buffer.alloc(32, 7).toString('base64');

const base = {
  DATABASE_URL: validUrl,
  CUSTOMER_ORIGIN: 'http://localhost:5173',
  ADMIN_ORIGIN: 'http://localhost:5174',
  TOTP_ENCRYPTION_KEY: key,
};

const production = {
  ...base,
  NODE_ENV: 'production',
  CUSTOMER_ORIGIN: 'https://chat.example.com',
  ADMIN_ORIGIN: 'https://admin.chat.example.com',
  STORAGE_DRIVER: 's3',
  STORAGE_S3_ENDPOINT: 'https://s3.example.com',
  STORAGE_S3_BUCKET: 'privatechat',
  STORAGE_S3_ACCESS_KEY_ID: 'access',
  STORAGE_S3_SECRET_ACCESS_KEY: 'secret',
};

describe('loadConfig', () => {
  it('applies defaults when optional variables are missing', () => {
    expect(loadConfig(base)).toMatchObject({
      nodeEnv: 'development',
      port: 3000,
      logLevel: 'info',
      databaseUrl: validUrl,
      trustProxy: 'loopback',
      argon2: { memoryKib: 65536, timeCost: 3 },
    });
    expect(loadConfig(base).totpEncryptionKey).toHaveLength(32);
  });

  it('coerces PORT from a string', () => {
    expect(loadConfig({ ...base, PORT: '8080' }).port).toBe(8080);
  });

  it('rejects a missing DATABASE_URL', () => {
    expect(() => loadConfig({ ...base, DATABASE_URL: undefined })).toThrow(/DATABASE_URL/);
  });

  it('rejects a non-postgres DATABASE_URL', () => {
    expect(() => loadConfig({ ...base, DATABASE_URL: 'mysql://x' })).toThrow(/DATABASE_URL/);
  });

  it('rejects an out-of-range PORT', () => {
    expect(() => loadConfig({ ...base, PORT: '70000' })).toThrow(/PORT/);
  });

  it('rejects origins with a path or trailing slash', () => {
    expect(() => loadConfig({ ...base, CUSTOMER_ORIGIN: 'http://localhost:5173/' })).toThrow(
      /CUSTOMER_ORIGIN/,
    );
  });

  it('rejects an encryption key that is not 32 bytes', () => {
    expect(() =>
      loadConfig({ ...base, TOTP_ENCRYPTION_KEY: Buffer.alloc(16).toString('base64') }),
    ).toThrow(/TOTP_ENCRYPTION_KEY/);
  });

  it('accepts a valid production configuration', () => {
    expect(loadConfig(production).nodeEnv).toBe('production');
  });

  it('accepts production with local object storage', () => {
    const localProd = {
      ...base,
      NODE_ENV: 'production',
      CUSTOMER_ORIGIN: 'https://chat.example.com',
      ADMIN_ORIGIN: 'https://admin.example.com',
      STORAGE_DRIVER: 'local',
      STORAGE_LOCAL_ROOT: '/var/lib/privatechat/object-storage',
    };
    expect(loadConfig(localProd).storage.driver).toBe('local');
  });

  it('refuses weakened password hashing parameters in production', () => {
    expect(() => loadConfig({ ...production, ARGON2_MEMORY_KIB: '4096' })).toThrow(
      /ARGON2_MEMORY_KIB/,
    );
    expect(() => loadConfig({ ...production, ARGON2_TIME_COST: '1' })).toThrow(/ARGON2_TIME_COST/);
  });

  it('refuses plain http origins in production', () => {
    expect(() => loadConfig({ ...production, ADMIN_ORIGIN: 'http://admin.example.com' })).toThrow(
      /ADMIN_ORIGIN/,
    );
  });

  it('never includes variable values in the error message', () => {
    try {
      loadConfig({ ...base, PORT: 'not-a-port' });
      expect.unreachable();
    } catch (error) {
      expect(String(error)).not.toContain('secret-password');
      expect(String(error)).not.toContain(key);
    }
  });
});
