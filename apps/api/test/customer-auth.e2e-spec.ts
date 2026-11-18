import { apiErrorBodySchema, isValidLoginCode, loginCodeBody } from '@privatechat/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { MINUTE_MS } from '../src/common/clock.js';
import { PasswordHasher } from '../src/security/password-hasher.service.js';
import {
  createTestApp,
  CUSTOMER_COOKIE,
  customerBrowser,
  nextIp,
  registerCustomer,
  resetDatabase,
  STRONG_PASSWORD,
  type TestApp,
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

describe('registration', () => {
  it('returns a login code, sets the session cookie and creates the conversation', async () => {
    const browser = customerBrowser(t, nextIp());
    const res = await browser.post('/api/c/auth/register', {
      nickname: '小明',
      realName: '王小明',
      phone: '+1 (415) 555-0100',
      password: STRONG_PASSWORD,
      passwordConfirm: STRONG_PASSWORD,
      timezone: 'America/Los_Angeles',
    });
    expect(res.status).toBe(201);
    expect(isValidLoginCode(res.body.loginCode)).toBe(true);
    expect(res.body.profile).toEqual({
      loginCode: res.body.loginCode,
      nickname: '小明',
      realName: '王小明',
      phone: '+14155550100',
      mustChangePassword: false,
    });
    expect(browser.cookie(CUSTOMER_COOKIE)).toBeTruthy();

    const customer = await t.prisma.customer.findUniqueOrThrow({
      where: { loginCode: res.body.loginCode },
      include: { conversation: true, sessions: true },
    });
    expect(customer.conversation).not.toBeNull();
    expect(customer.sessions).toHaveLength(1);
    expect(customer.lastTimezone).toBe('America/Los_Angeles');

    const me = await browser.get('/api/c/me');
    expect(me.status).toBe(200);
    expect(me.body.loginCode).toBe(res.body.loginCode);
  });

  it('ACC-01/02/03: same real name, phone and password register as separate accounts', async () => {
    const same = { realName: '李华', phone: '13800000000' };
    const a = await registerCustomer(t, same);
    const b = await registerCustomer(t, same);
    expect(a.loginCode).not.toBe(b.loginCode);
    const rows = await t.prisma.customer.findMany({ orderBy: { createdAt: 'asc' } });
    expect(rows).toHaveLength(2);
    expect(rows[0]!.passwordHash).not.toBe(rows[1]!.passwordHash);
  });

  it('AUTH-02: stores only an Argon2id hash', async () => {
    const { customerId } = await registerCustomer(t);
    const row = await t.prisma.customer.findUniqueOrThrow({ where: { id: customerId } });
    expect(row.passwordHash.startsWith('$argon2id$')).toBe(true);
    expect(row.passwordHash).not.toContain(STRONG_PASSWORD);
  });

  it.each([
    ['too short', 'abc12345', 'abc12345', 'password'],
    ['mismatch', STRONG_PASSWORD, `${STRONG_PASSWORD}x`, 'passwordConfirm'],
    ['common', 'password1234', 'password1234', 'password'],
    ['repetitive', 'aaaabbbbaaaa', 'aaaabbbbaaaa', 'password'],
  ])(
    'AUTH-01: rejects a %s password on the server',
    async (_, password, passwordConfirm, field) => {
      const res = await customerBrowser(t, nextIp()).post('/api/c/auth/register', {
        nickname: '小明',
        password,
        passwordConfirm,
      });
      expect(res.status).toBe(400);
      expect(errorCode(res.body)).toBe('VALIDATION_FAILED');
      expect(res.body.error.fields[field]).toBeTruthy();
      expect(await t.prisma.customer.count()).toBe(0);
    },
  );

  it('rejects an invalid phone number and an empty nickname', async () => {
    const res = await customerBrowser(t, nextIp()).post('/api/c/auth/register', {
      nickname: '   ',
      phone: 'abc',
      password: STRONG_PASSWORD,
      passwordConfirm: STRONG_PASSWORD,
    });
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.fields).sort()).toEqual(['nickname', 'phone']);
  });

  it('AUTH-07: rejects registrations with the honeypot field filled', async () => {
    const res = await customerBrowser(t, nextIp()).post('/api/c/auth/register', {
      nickname: '小明',
      password: STRONG_PASSWORD,
      passwordConfirm: STRONG_PASSWORD,
      website: 'http://spam.example',
    });
    expect(res.status).toBe(400);
    expect(await t.prisma.customer.count()).toBe(0);
  });

  it('AUTH-08: rejects registration while registration is closed', async () => {
    await t.prisma.systemSetting.create({
      data: { key: 'registration_open', value: false, updatedAt: t.clock.now() },
    });
    const browser = customerBrowser(t, nextIp());
    expect((await browser.get('/api/c/auth/registration-status')).body).toEqual({ open: false });
    const res = await browser.post('/api/c/auth/register', {
      nickname: '小明',
      password: STRONG_PASSWORD,
      passwordConfirm: STRONG_PASSWORD,
    });
    expect(res.status).toBe(403);
    expect(errorCode(res.body)).toBe('REGISTRATION_CLOSED');
  });

  it('AUTH-06: allows at most 10 registrations per IP per hour', async () => {
    const browser = customerBrowser(t, nextIp());
    for (let i = 0; i < 10; i++) await registerCustomer(t, {}, browser);
    const res = await browser.post('/api/c/auth/register', {
      nickname: '小明',
      password: STRONG_PASSWORD,
      passwordConfirm: STRONG_PASSWORD,
    });
    expect(res.status).toBe(429);
    expect(res.headers['retry-after']).toBeDefined();

    t.clock.advance(61 * MINUTE_MS);
    await registerCustomer(t, {}, browser);
  });

  it('ACC-09: concurrent registrations get distinct codes and respect the per-IP limit', async () => {
    const ips = [nextIp(), nextIp(), nextIp(), nextIp()];
    // 第一个 IP 发 20 个请求，其余各 10 个：应恰好成功 40 个
    const plan = [...Array(20).fill(ips[0]), ...ips.slice(1).flatMap((ip) => Array(10).fill(ip))];
    const results = await Promise.all(
      plan.map((ip: string) =>
        customerBrowser(t, ip).post('/api/c/auth/register', {
          nickname: '并发',
          password: STRONG_PASSWORD,
          passwordConfirm: STRONG_PASSWORD,
        }),
      ),
    );
    const ok = results.filter((r) => r.status === 201);
    const limited = results.filter((r) => r.status === 429);
    expect(ok).toHaveLength(40);
    expect(limited).toHaveLength(10);
    expect(new Set(ok.map((r) => r.body.loginCode)).size).toBe(40);
    const sessions = await t.prisma.customerSession.groupBy({
      by: ['customerId'],
      _count: { _all: true },
    });
    expect(sessions).toHaveLength(40);
    expect(sessions.every((s) => s._count._all === 1)).toBe(true);
  });
});

describe('login', () => {
  it('ACC-07/10: each customer logs into their own account; two devices see the same code', async () => {
    const a = await registerCustomer(t, { nickname: 'A' });
    const b = await registerCustomer(t, { nickname: 'B' });

    const phone = customerBrowser(t, nextIp());
    const laptop = customerBrowser(
      t,
      nextIp(),
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140.0.0.0',
    );
    for (const device of [phone, laptop]) {
      const res = await device.post('/api/c/auth/login', {
        loginCode: a.loginCode,
        password: a.password,
      });
      expect(res.status).toBe(200);
      expect((await device.get('/api/c/me')).body.loginCode).toBe(a.loginCode);
    }
    expect((await b.browser.get('/api/c/me')).body).toMatchObject({
      loginCode: b.loginCode,
      nickname: 'B',
    });

    const sessions = await phone.get('/api/c/me/sessions');
    // 注册时的会话 + 两台设备
    expect(sessions.body).toHaveLength(3);
    expect(sessions.body.filter((s: { current: boolean }) => s.current)).toHaveLength(1);
  });

  it('ACC-08 / AUTH-03: wrong password and unknown account fail identically', async () => {
    const a = await registerCustomer(t);
    const b = await registerCustomer(t, { password: 'other-secret-phrase-7' });
    const hasher = t.app.get(PasswordHasher);
    const verify = vi.spyOn(hasher, 'verify');

    const browser = customerBrowser(t, nextIp());
    const wrong = await browser.post('/api/c/auth/login', {
      loginCode: b.loginCode,
      password: a.password,
    });
    const unknown = await browser.post('/api/c/auth/login', {
      loginCode: 'PC-ZZZZZZZZ',
      password: a.password,
    });
    const garbage = await browser.post('/api/c/auth/login', {
      loginCode: 'nonsense',
      password: a.password,
    });

    for (const res of [wrong, unknown, garbage]) {
      expect(res.status).toBe(401);
      expect(res.body).toEqual(wrong.body);
    }
    expect(errorCode(wrong.body)).toBe('AUTH_INVALID_CREDENTIALS');
    // 每次都做了一次哈希验证（账号不存在时验证假哈希），响应时间一致
    expect(verify).toHaveBeenCalledTimes(3);
    verify.mockRestore();
    expect(browser.cookie(CUSTOMER_COOKIE)).toBeUndefined();
  });

  it('ACC-12: accepts lowercase, spaced and prefix-less login codes', async () => {
    const { loginCode, password } = await registerCustomer(t);
    const body = loginCodeBody(loginCode);
    const spaced = `${body.slice(0, 4)} ${body.slice(4)}`;
    for (const variant of [loginCode.toLowerCase(), ` ${loginCode} `, body.toLowerCase(), spaced]) {
      const res = await customerBrowser(t, nextIp()).post('/api/c/auth/login', {
        loginCode: variant,
        password,
      });
      expect(res.status, variant).toBe(200);
    }
  });

  it('AUTH-04: five failures from one IP lock that code on that IP for 15 minutes', async () => {
    const { loginCode, password } = await registerCustomer(t);
    const attacker = customerBrowser(t, nextIp());
    for (let i = 0; i < 5; i++) {
      const res = await attacker.post('/api/c/auth/login', {
        loginCode,
        password: 'wrong-password-123',
      });
      expect(res.status).toBe(401);
    }
    const locked = await attacker.post('/api/c/auth/login', { loginCode, password });
    expect(locked.status).toBe(429);
    expect(errorCode(locked.body)).toBe('AUTH_LOCKED');
    expect(Number(locked.headers['retry-after'])).toBeGreaterThan(14 * 60);

    t.clock.advance(15 * MINUTE_MS + 1000);
    expect((await attacker.post('/api/c/auth/login', { loginCode, password })).status).toBe(200);
  });

  it('AUTH-05: failures from another IP do not lock the owner out', async () => {
    const { loginCode, password } = await registerCustomer(t);
    const attacker = customerBrowser(t, nextIp());
    for (let i = 0; i < 5; i++) {
      await attacker.post('/api/c/auth/login', { loginCode, password: 'wrong-password-123' });
    }
    const owner = customerBrowser(t, nextIp());
    expect((await owner.post('/api/c/auth/login', { loginCode, password })).status).toBe(200);
  });

  it('locks a code after 20 failures within an hour from many IPs', async () => {
    const { loginCode, password } = await registerCustomer(t);
    for (let i = 0; i < 20; i++) {
      await customerBrowser(t, nextIp()).post('/api/c/auth/login', {
        loginCode,
        password: 'wrong-password-123',
      });
    }
    const res = await customerBrowser(t, nextIp()).post('/api/c/auth/login', {
      loginCode,
      password,
    });
    expect(res.status).toBe(429);
    expect(errorCode(res.body)).toBe('AUTH_LOCKED');
  });

  it('AUTH-06: an IP is limited to 10 login attempts per minute', async () => {
    const browser = customerBrowser(t, nextIp());
    for (let i = 0; i < 10; i++) {
      const res = await browser.post('/api/c/auth/login', {
        loginCode: `PC-2222222${(i % 8) + 2}`,
        password: 'x',
      });
      expect(res.status).toBe(401);
    }
    const res = await browser.post('/api/c/auth/login', {
      loginCode: 'PC-33333333',
      password: 'x',
    });
    expect(res.status).toBe(429);
    expect(errorCode(res.body)).toBe('RATE_LIMITED');
    t.clock.advance(MINUTE_MS + 1000);
    expect(
      (await browser.post('/api/c/auth/login', { loginCode: 'PC-33333333', password: 'x' })).status,
    ).toBe(401);
  });

  it('upgrades a hash made with weaker parameters on login', async () => {
    const { customerId, loginCode, password } = await registerCustomer(t);
    const argon2 = (await import('argon2')).default;
    const weak = await argon2.hash(password, {
      type: argon2.argon2id,
      memoryCost: 1024,
      timeCost: 1,
      parallelism: 2,
    });
    await t.prisma.customer.update({ where: { id: customerId }, data: { passwordHash: weak } });
    expect(
      (await customerBrowser(t, nextIp()).post('/api/c/auth/login', { loginCode, password }))
        .status,
    ).toBe(200);
    const row = await t.prisma.customer.findUniqueOrThrow({ where: { id: customerId } });
    expect(row.passwordHash).not.toBe(weak);
    expect(row.passwordHash).toContain('p=1');
  });
});

describe('session lifecycle', () => {
  it('AUTH-11: logout invalidates the session; the old cookie gets 401', async () => {
    const { browser } = await registerCustomer(t);
    const oldToken = browser.cookie(CUSTOMER_COOKIE)!;
    expect((await browser.post('/api/c/auth/logout')).status).toBe(204);
    expect(browser.cookie(CUSTOMER_COOKIE)).toBeUndefined();

    browser.setCookie(CUSTOMER_COOKIE, oldToken);
    const res = await browser.get('/api/c/me');
    expect(res.status).toBe(401);
    expect(errorCode(res.body)).toBe('AUTH_SESSION_EXPIRED');
  });

  it('expires sessions after 14 idle days', async () => {
    const { browser } = await registerCustomer(t);
    t.clock.advance(13 * 24 * 60 * MINUTE_MS);
    expect((await browser.get('/api/c/me')).status).toBe(200);
    // 第 27 天：距上次活动超过 14 天，但仍在 30 天有效期内
    t.clock.advance(14 * 24 * 60 * MINUTE_MS + MINUTE_MS);
    expect((await browser.get('/api/c/me')).status).toBe(401);
  });

  it('expires sessions 30 days after login even when active', async () => {
    const { browser } = await registerCustomer(t);
    for (let day = 7; day <= 28; day += 7) {
      t.clock.advance(7 * 24 * 60 * MINUTE_MS);
      expect((await browser.get('/api/c/me')).status, `day ${day}`).toBe(200);
    }
    t.clock.advance(2 * 24 * 60 * MINUTE_MS + MINUTE_MS);
    expect((await browser.get('/api/c/me')).status).toBe(401);
  });

  it('ignores a tampered cookie', async () => {
    const browser = customerBrowser(t, nextIp());
    browser.setCookie(CUSTOMER_COOKIE, 'forged-token');
    expect((await browser.get('/api/c/me')).status).toBe(401);
  });
});

describe('profile and password', () => {
  it('ACC-13: customers can change only their nickname', async () => {
    const { browser, loginCode } = await registerCustomer(t, { realName: '王小明' });
    const rejected = await browser.patch('/api/c/me', {
      nickname: '新名字',
      loginCode: 'PC-ZZZZZZZZ',
    });
    expect(rejected.status).toBe(400);
    const rejectedName = await browser.patch('/api/c/me', { nickname: '新名字', realName: '张三' });
    expect(rejectedName.status).toBe(400);

    const ok = await browser.patch('/api/c/me', { nickname: '新名字' });
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ loginCode, nickname: '新名字', realName: '王小明' });
  });

  it('AUTH-12: changing the password revokes other devices but keeps this one', async () => {
    const { browser, loginCode, password } = await registerCustomer(t);
    const other = customerBrowser(t, nextIp());
    await other.post('/api/c/auth/login', { loginCode, password });

    const newPassword = 'harbor-violet-stone-58';
    const res = await browser.post('/api/c/me/password', {
      currentPassword: password,
      newPassword,
      newPasswordConfirm: newPassword,
    });
    expect(res.status).toBe(200);
    expect((await browser.get('/api/c/me')).status).toBe(200);
    expect((await other.get('/api/c/me')).status).toBe(401);

    const fresh = customerBrowser(t, nextIp());
    expect((await fresh.post('/api/c/auth/login', { loginCode, password })).status).toBe(401);
    expect(
      (await fresh.post('/api/c/auth/login', { loginCode, password: newPassword })).status,
    ).toBe(200);
  });

  it('can keep other devices signed in when asked', async () => {
    const { browser, loginCode, password } = await registerCustomer(t);
    const other = customerBrowser(t, nextIp());
    await other.post('/api/c/auth/login', { loginCode, password });
    const newPassword = 'harbor-violet-stone-58';
    await browser.post('/api/c/me/password', {
      currentPassword: password,
      newPassword,
      newPasswordConfirm: newPassword,
      revokeOtherSessions: false,
    });
    expect((await other.get('/api/c/me')).status).toBe(200);
  });

  it('requires the current password and rejects passwords containing the login code', async () => {
    const { browser, loginCode } = await registerCustomer(t);
    const newPassword = 'harbor-violet-stone-58';
    const missing = await browser.post('/api/c/me/password', {
      newPassword,
      newPasswordConfirm: newPassword,
    });
    expect(missing.status).toBe(400);
    expect(missing.body.error.fields.currentPassword).toBeTruthy();

    const withCode = `x-${loginCodeBody(loginCode).toLowerCase()}-y`;
    const res = await browser.post('/api/c/me/password', {
      currentPassword: STRONG_PASSWORD,
      newPassword: withCode,
      newPasswordConfirm: withCode,
    });
    expect(res.status).toBe(400);
    expect(res.body.error.fields.newPassword).toBeTruthy();
  });

  it('counts wrong current passwords towards the lockout', async () => {
    const { browser } = await registerCustomer(t);
    const newPassword = 'harbor-violet-stone-58';
    for (let i = 0; i < 5; i++) {
      const res = await browser.post('/api/c/me/password', {
        currentPassword: 'wrong-password-123',
        newPassword,
        newPasswordConfirm: newPassword,
      });
      expect(res.status).toBe(400);
    }
    const res = await browser.post('/api/c/me/password', {
      currentPassword: STRONG_PASSWORD,
      newPassword,
      newPasswordConfirm: newPassword,
    });
    expect(res.status).toBe(429);
  });

  it('ISO-05: a customer cannot revoke another customer’s session', async () => {
    const a = await registerCustomer(t);
    const b = await registerCustomer(t);
    const bSession = await t.prisma.customerSession.findFirstOrThrow({
      where: { customerId: b.customerId },
    });

    const res = await a.browser.delete(`/api/c/me/sessions/${bSession.id}`);
    expect(res.status).toBe(404);
    expect((await a.browser.delete('/api/c/me/sessions/not-a-uuid')).status).toBe(404);
    expect((await b.browser.get('/api/c/me')).status).toBe(200);
  });

  it('revokes one of my own devices', async () => {
    const { browser, loginCode, password, customerId } = await registerCustomer(t);
    const other = customerBrowser(t, nextIp());
    await other.post('/api/c/auth/login', { loginCode, password });
    const sessions = await browser.get('/api/c/me/sessions');
    const target = sessions.body.find((s: { current: boolean }) => !s.current);

    expect((await browser.delete(`/api/c/me/sessions/${target.id}`)).status).toBe(204);
    expect((await other.get('/api/c/me')).status).toBe(401);
    expect((await browser.get('/api/c/me')).status).toBe(200);
    expect(
      await t.prisma.customerSession.count({ where: { customerId, revokeReason: 'self_revoked' } }),
    ).toBe(1);
  });

  it('ISO-07: the profile response contains no back-office fields', async () => {
    const { browser } = await registerCustomer(t, { realName: '王小明', phone: '13800000000' });
    const me = await browser.get('/api/c/me');
    expect(Object.keys(me.body).sort()).toEqual(
      ['loginCode', 'mustChangePassword', 'nickname', 'phone', 'realName'].sort(),
    );
  });
});
