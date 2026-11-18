import { apiErrorBodySchema } from '@privatechat/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MINUTE_MS } from '../src/common/clock.js';
import { PasswordHasher } from '../src/security/password-hasher.service.js';
import { base32Decode, hotp, totpStep } from '../src/security/totp.js';
import {
  ADMIN_COOKIE,
  ADMIN_PASSWORD,
  adminBrowser,
  createTestApp,
  loginAdmin,
  reauth,
  resetDatabase,
  seedAdmin,
  type TestApp,
  totpCode,
} from './helpers.js';

let t: TestApp;

beforeAll(async () => {
  t = await createTestApp();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await resetDatabase(t.prisma);
});

function errorCode(body: unknown): string {
  return apiErrorBodySchema.parse(body).error.code;
}

async function seedAdminWithoutMfa(username = 'newops') {
  const now = t.clock.now();
  return t.prisma.adminUser.create({
    data: {
      username,
      displayName: '服务号',
      passwordHash: await t.app.get(PasswordHasher).hash(ADMIN_PASSWORD),
      passwordChangedAt: now,
      createdAt: now,
    },
  });
}

describe('AUTH-16: admin MFA', () => {
  it('requires binding TOTP on first login and returns recovery codes once', async () => {
    await seedAdminWithoutMfa();
    const browser = adminBrowser(t);
    const login = await browser.post('/api/a/auth/login', {
      username: 'NewOps',
      password: ADMIN_PASSWORD,
    });
    expect(login.status).toBe(200);
    expect(login.body).toEqual({ next: 'mfa_setup' });
    const pendingToken = browser.cookie(ADMIN_COOKIE)!;

    // 临时会话不能访问业务接口
    expect((await browser.get('/api/a/me')).status).toBe(401);
    expect((await browser.get('/api/a/customers')).status).toBe(401);

    const setup = await browser.get('/api/a/auth/mfa/setup');
    expect(setup.status).toBe(200);
    expect(setup.body.otpauthUrl).toMatch(/^otpauth:\/\/totp\//);
    const secret = base32Decode(setup.body.secret);

    expect((await browser.post('/api/a/auth/mfa/setup', { code: '000000' })).status).toBe(400);
    const done = await browser.post('/api/a/auth/mfa/setup', {
      code: hotp(secret, totpStep(t.clock.now())),
    });
    expect(done.status).toBe(200);
    expect(done.body.recoveryCodes).toHaveLength(10);
    expect(done.body.recoveryCodes[0]).toMatch(/^[2-9A-Z]{5}-[2-9A-Z]{5}$/);

    // MFA 通过后令牌更换，旧的临时令牌失效
    expect(browser.cookie(ADMIN_COOKIE)).not.toBe(pendingToken);
    expect((await browser.get('/api/a/me')).status).toBe(200);
    const stale = adminBrowser(t);
    stale.setCookie(ADMIN_COOKIE, pendingToken);
    expect((await stale.get('/api/a/me')).status).toBe(401);

    // 已启用后不能再走绑定流程
    const again = adminBrowser(t);
    await again.post('/api/a/auth/login', { username: 'newops', password: ADMIN_PASSWORD });
    expect((await again.get('/api/a/auth/mfa/setup')).status).toBe(409);

    const stored = await t.prisma.adminRecoveryCode.findMany();
    expect(stored).toHaveLength(10);
    expect(stored.some((r) => done.body.recoveryCodes.includes(r.codeHash))).toBe(false);
    const row = await t.prisma.adminUser.findUniqueOrThrow({ where: { username: 'newops' } });
    expect(Buffer.from(row.totpSecretEnc!).includes(secret)).toBe(false);
  });

  it('cannot log in without the TOTP code', async () => {
    const admin = await seedAdmin(t);
    const browser = adminBrowser(t);
    const login = await browser.post('/api/a/auth/login', {
      username: admin.username,
      password: ADMIN_PASSWORD,
    });
    expect(login.body).toEqual({ next: 'mfa' });
    expect((await browser.get('/api/a/me')).status).toBe(401);
    const wrong = await browser.post('/api/a/auth/mfa', { code: '123456' });
    expect(wrong.status).toBe(400);
    expect((await browser.get('/api/a/me')).status).toBe(401);
  });

  it('rejects a reused TOTP code', async () => {
    const admin = await seedAdmin(t);
    const code = totpCode(t, admin.totpSecret);
    const first = adminBrowser(t);
    await first.post('/api/a/auth/login', { username: admin.username, password: ADMIN_PASSWORD });
    expect((await first.post('/api/a/auth/mfa', { code })).status).toBe(204);

    const second = adminBrowser(t);
    await second.post('/api/a/auth/login', { username: admin.username, password: ADMIN_PASSWORD });
    expect((await second.post('/api/a/auth/mfa', { code })).status).toBe(400);
  });

  it('accepts each recovery code exactly once', async () => {
    await seedAdminWithoutMfa();
    const setupBrowser = adminBrowser(t);
    await setupBrowser.post('/api/a/auth/login', { username: 'newops', password: ADMIN_PASSWORD });
    const setup = await setupBrowser.get('/api/a/auth/mfa/setup');
    const secret = base32Decode(setup.body.secret);
    const done = await setupBrowser.post('/api/a/auth/mfa/setup', {
      code: hotp(secret, totpStep(t.clock.now())),
    });
    const recoveryCode: string = done.body.recoveryCodes[0];

    const a = adminBrowser(t);
    await a.post('/api/a/auth/login', { username: 'newops', password: ADMIN_PASSWORD });
    expect(
      (await a.post('/api/a/auth/mfa', { code: recoveryCode.toLowerCase().replace('-', ' ') }))
        .status,
    ).toBe(204);

    const b = adminBrowser(t);
    await b.post('/api/a/auth/login', { username: 'newops', password: ADMIN_PASSWORD });
    expect((await b.post('/api/a/auth/mfa', { code: recoveryCode })).status).toBe(400);

    const audit = await t.prisma.auditLog.findMany({
      where: { action: 'admin.recovery_code_used' },
    });
    expect(audit).toHaveLength(1);
    expect(audit[0]!.metadata).toEqual({ remaining: 9 });
  });

  it('pending sessions expire after 5 minutes', async () => {
    const admin = await seedAdmin(t);
    const browser = adminBrowser(t);
    await browser.post('/api/a/auth/login', { username: admin.username, password: ADMIN_PASSWORD });
    t.clock.advance(5 * MINUTE_MS + 1000);
    expect(
      (await browser.post('/api/a/auth/mfa', { code: totpCode(t, admin.totpSecret) })).status,
    ).toBe(401);
  });

  it('wrong password and unknown username fail identically and lock after 5 failures', async () => {
    const admin = await seedAdmin(t);
    const browser = adminBrowser(t);
    const unknown = await browser.post('/api/a/auth/login', {
      username: 'nobody',
      password: ADMIN_PASSWORD,
    });
    const wrong = await browser.post('/api/a/auth/login', {
      username: admin.username,
      password: 'nope-nope-nope',
    });
    expect(unknown.status).toBe(401);
    expect(wrong.body).toEqual(unknown.body);
    expect(browser.cookie(ADMIN_COOKIE)).toBeUndefined();

    for (let i = 0; i < 4; i++) {
      await browser.post('/api/a/auth/login', {
        username: admin.username,
        password: 'nope-nope-nope',
      });
    }
    const locked = await browser.post('/api/a/auth/login', {
      username: admin.username,
      password: ADMIN_PASSWORD,
    });
    expect(locked.status).toBe(429);
    expect(errorCode(locked.body)).toBe('AUTH_LOCKED');
  });

  it('counts wrong MFA codes towards the lockout', async () => {
    const admin = await seedAdmin(t);
    const browser = adminBrowser(t);
    await browser.post('/api/a/auth/login', { username: admin.username, password: ADMIN_PASSWORD });
    for (let i = 0; i < 5; i++) {
      expect((await browser.post('/api/a/auth/mfa', { code: '000000' })).status).toBe(400);
    }
    const res = await browser.post('/api/a/auth/mfa', { code: totpCode(t, admin.totpSecret) });
    expect(res.status).toBe(429);
  });
});

describe('AUTH-17: re-authentication for sensitive actions', () => {
  it('is valid for 10 minutes after MFA', async () => {
    const admin = await seedAdmin(t);
    const browser = await loginAdmin(t, admin);
    const newPassword = 'second-lantern-harbor-77';
    const body = { currentPassword: ADMIN_PASSWORD, newPassword, newPasswordConfirm: newPassword };

    t.clock.advance(10 * MINUTE_MS + 1000);
    const stale = await browser.post('/api/a/me/password', body);
    expect(stale.status).toBe(403);
    expect(errorCode(stale.body)).toBe('ADMIN_REAUTH_REQUIRED');

    expect((await browser.post('/api/a/auth/reauth', { code: '000000' })).status).toBe(400);
    await reauth(t, browser, admin.totpSecret);
    expect((await browser.post('/api/a/me/password', body)).status).toBe(204);
  });
});

describe('admin account', () => {
  it('changing the password revokes other admin devices', async () => {
    const admin = await seedAdmin(t);
    const laptop = await loginAdmin(t, admin);
    const phone = await loginAdmin(t, admin, adminBrowser(t, '198.51.100.30'));
    const sessions = await laptop.get('/api/a/me/sessions');
    expect(sessions.body).toHaveLength(2);

    await reauth(t, laptop, admin.totpSecret);
    const newPassword = 'second-lantern-harbor-77';
    const res = await laptop.post('/api/a/me/password', {
      currentPassword: ADMIN_PASSWORD,
      newPassword,
      newPasswordConfirm: newPassword,
    });
    expect(res.status).toBe(204);
    expect((await phone.get('/api/a/me')).status).toBe(401);
    expect((await laptop.get('/api/a/me')).status).toBe(200);
  });

  it('rejects weak or identifier-based admin passwords', async () => {
    const admin = await seedAdmin(t, 'operator');
    const browser = await loginAdmin(t, admin);
    for (const newPassword of ['short-pw-1', 'my-operator-pass-1']) {
      const res = await browser.post('/api/a/me/password', {
        currentPassword: ADMIN_PASSWORD,
        newPassword,
        newPasswordConfirm: newPassword,
      });
      expect(res.status, newPassword).toBe(400);
    }
  });

  it('revokes a lost device and logs out', async () => {
    const admin = await seedAdmin(t);
    const laptop = await loginAdmin(t, admin);
    const phone = await loginAdmin(t, admin, adminBrowser(t, '198.51.100.30'));
    const sessions = await laptop.get('/api/a/me/sessions');
    const other = sessions.body.find((s: { current: boolean }) => !s.current);
    expect((await laptop.delete(`/api/a/me/sessions/${other.id}`)).status).toBe(204);
    expect((await phone.get('/api/a/me')).status).toBe(401);

    expect((await laptop.post('/api/a/auth/logout')).status).toBe(204);
    expect((await laptop.get('/api/a/me')).status).toBe(401);
  });

  it('expires admin sessions after 7 idle days', async () => {
    const admin = await seedAdmin(t);
    const browser = await loginAdmin(t, admin);
    t.clock.advance(6 * 24 * 60 * MINUTE_MS);
    expect((await browser.get('/api/a/me')).status).toBe(200);
    t.clock.advance(7 * 24 * 60 * MINUTE_MS + MINUTE_MS);
    expect((await browser.get('/api/a/me')).status).toBe(401);
  });
});
