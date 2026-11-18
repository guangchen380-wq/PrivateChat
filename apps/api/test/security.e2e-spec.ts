import { apiErrorBodySchema, isValidLoginCode } from '@privatechat/shared';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  ADMIN_COOKIE,
  ADMIN_ORIGIN,
  adminBrowser,
  Browser,
  createTestApp,
  CUSTOMER_COOKIE,
  CUSTOMER_ORIGIN,
  customerBrowser,
  loginAdmin,
  nextIp,
  registerCustomer,
  resetDatabase,
  seedAdmin,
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

const SAMPLE_ID = '0196f000-0000-7000-8000-000000000000';

const CUSTOMER_ENDPOINTS: [string, string][] = [
  ['post', '/api/c/auth/logout'],
  ['get', '/api/c/me'],
  ['patch', '/api/c/me'],
  ['post', '/api/c/me/password'],
  ['get', '/api/c/me/sessions'],
  ['delete', `/api/c/me/sessions/${SAMPLE_ID}`],
  ['get', '/api/c/conversation'],
  ['get', '/api/c/messages'],
  ['get', '/api/c/sync?afterSeq=0'],
  ['post', '/api/c/messages'],
  ['post', '/api/c/attachments'],
  ['get', `/api/c/attachments/${SAMPLE_ID}`],
];

const ADMIN_ENDPOINTS: [string, string][] = [
  ['post', '/api/a/auth/reauth'],
  ['post', '/api/a/auth/logout'],
  ['get', '/api/a/me'],
  ['post', '/api/a/me/password'],
  ['get', '/api/a/me/sessions'],
  ['delete', `/api/a/me/sessions/${SAMPLE_ID}`],
  ['get', '/api/a/customers'],
  ['get', `/api/a/customers/${SAMPLE_ID}`],
  ['patch', `/api/a/customers/${SAMPLE_ID}`],
  ['post', `/api/a/customers/${SAMPLE_ID}/disable`],
  ['post', `/api/a/customers/${SAMPLE_ID}/enable`],
  ['post', `/api/a/customers/${SAMPLE_ID}/delete`],
  ['post', `/api/a/customers/${SAMPLE_ID}/password-reset`],
  ['post', `/api/a/customers/${SAMPLE_ID}/recovery-links`],
  ['get', `/api/a/customers/${SAMPLE_ID}/sessions`],
  ['delete', `/api/a/customers/${SAMPLE_ID}/sessions/${SAMPLE_ID}`],
  ['delete', `/api/a/customers/${SAMPLE_ID}/sessions`],
  ['get', '/api/a/settings/registration'],
  ['put', '/api/a/settings/registration'],
  ['get', '/api/a/audit-logs'],
  ['get', '/api/a/unread-summary'],
  ['get', '/api/a/conversations/changes?since=2020-01-01T00:00:00.000Z'],
  ['get', `/api/a/conversations/${SAMPLE_ID}`],
  ['get', `/api/a/conversations/${SAMPLE_ID}/messages`],
  ['get', `/api/a/conversations/${SAMPLE_ID}/sync?afterSeq=0`],
  ['post', `/api/a/conversations/${SAMPLE_ID}/messages`],
  ['post', `/api/a/conversations/${SAMPLE_ID}/attachments`],
  ['get', `/api/a/attachments/${SAMPLE_ID}`],
];

describe('ISO-01/02/08: authentication realms are isolated', () => {
  it('ISO-08: rejects every protected endpoint without a session', async () => {
    const anonCustomer = customerBrowser(t, nextIp());
    const anonAdmin = adminBrowser(t);
    for (const [method, path] of CUSTOMER_ENDPOINTS) {
      const res = await anonCustomer.send(method as 'get', path, method === 'get' ? undefined : {});
      expect(res.status, `${method} ${path}`).toBe(401);
    }
    for (const [method, path] of ADMIN_ENDPOINTS) {
      const res = await anonAdmin.send(method as 'get', path, method === 'get' ? undefined : {});
      expect(res.status, `${method} ${path}`).toBe(401);
    }
  });

  it('ISO-01: a customer session cookie gets 401 on every admin endpoint', async () => {
    const { browser } = await registerCustomer(t);
    const token = browser.cookie(CUSTOMER_COOKIE)!;
    const intruder = adminBrowser(t);
    // 同时用客户 Cookie 名和管理员 Cookie 名带上客户令牌
    intruder.setCookie(CUSTOMER_COOKIE, token);
    intruder.setCookie(ADMIN_COOKIE, token);
    for (const [method, path] of ADMIN_ENDPOINTS) {
      const res = await intruder.send(method as 'get', path, method === 'get' ? undefined : {});
      expect(res.status, `${method} ${path}`).toBe(401);
    }
  });

  it('ISO-02: an admin session cookie gets 401 on every customer endpoint', async () => {
    const admin = await seedAdmin(t);
    const ops = await loginAdmin(t, admin);
    const token = ops.cookie(ADMIN_COOKIE)!;
    const intruder = customerBrowser(t, nextIp());
    intruder.setCookie(ADMIN_COOKIE, token);
    intruder.setCookie(CUSTOMER_COOKIE, token);
    for (const [method, path] of CUSTOMER_ENDPOINTS) {
      const res = await intruder.send(method as 'get', path, method === 'get' ? undefined : {});
      expect(res.status, `${method} ${path}`).toBe(401);
    }
  });

  it('ISO-03: customer endpoints ignore injected customer or session IDs', async () => {
    const a = await registerCustomer(t, { nickname: 'A' });
    const b = await registerCustomer(t, { nickname: 'B' });
    const me = await a.browser.get(`/api/c/me?customerId=${b.customerId}`);
    expect(me.body.loginCode).toBe(a.loginCode);
    const patched = await a.browser.patch('/api/c/me', {
      nickname: 'A2',
      customerId: b.customerId,
    });
    expect(patched.status).toBe(400);
    expect((await b.browser.get('/api/c/me')).body.nickname).toBe('B');
  });
});

describe('AUTH-19: CSRF protection', () => {
  it('rejects state-changing requests from another origin or without an origin', async () => {
    await registerCustomer(t);
    const evil = new Browser(t.app, 'https://evil.example', nextIp());
    const res = await evil.post('/api/c/auth/register', {
      nickname: 'x',
      password: STRONG_PASSWORD,
      passwordConfirm: STRONG_PASSWORD,
    });
    expect(res.status).toBe(403);
    expect(errorCode(res.body)).toBe('ORIGIN_REJECTED');

    const noOrigin = await request(t.app.getHttpServer())
      .post('/api/c/auth/login')
      .send({ loginCode: 'x', password: 'y' });
    expect(noOrigin.status).toBe(403);
  });

  it('does not accept the customer origin on admin endpoints or vice versa', async () => {
    const wrongForAdmin = new Browser(t.app, CUSTOMER_ORIGIN);
    expect(
      (await wrongForAdmin.post('/api/a/auth/login', { username: 'ops', password: 'x' })).status,
    ).toBe(403);
    const wrongForCustomer = new Browser(t.app, ADMIN_ORIGIN, nextIp());
    expect(
      (await wrongForCustomer.post('/api/c/auth/login', { loginCode: 'x', password: 'y' })).status,
    ).toBe(403);
  });

  it('rejects form-encoded and text bodies (no simple cross-site requests)', async () => {
    for (const type of [
      'application/x-www-form-urlencoded',
      'text/plain',
      'multipart/form-data; boundary=x',
    ]) {
      const res = await request(t.app.getHttpServer())
        .post('/api/c/auth/login')
        .set('Origin', CUSTOMER_ORIGIN)
        .set('Content-Type', type)
        .send('loginCode=x&password=y');
      expect(res.status, type).toBe(415);
      expect(errorCode(res.body)).toBe('UNSUPPORTED_MEDIA_TYPE');
    }
  });

  it('allows safe methods without an origin', async () => {
    const res = await request(t.app.getHttpServer()).get('/api/c/auth/registration-status');
    expect(res.status).toBe(200);
  });
});

describe('AUTH-09: cookie attributes', () => {
  it('sets __Host- cookies that are HttpOnly, Secure, SameSite=Lax and Path=/', async () => {
    const browser = customerBrowser(t, nextIp());
    const res = await browser.post('/api/c/auth/register', {
      nickname: 'x',
      password: STRONG_PASSWORD,
      passwordConfirm: STRONG_PASSWORD,
    });
    const cookie = (res.headers['set-cookie'] as unknown as string[])[0]!;
    expect(cookie.startsWith(`${CUSTOMER_COOKIE}=`)).toBe(true);
    expect(cookie).toMatch(/; HttpOnly/i);
    expect(cookie).toMatch(/; Secure/i);
    expect(cookie).toMatch(/; SameSite=Lax/i);
    expect(cookie).toMatch(/; Path=\//i);
    expect(cookie).not.toMatch(/Domain=/i);
    // 响应体里没有令牌
    expect(JSON.stringify(res.body)).not.toContain(browser.cookie(CUSTOMER_COOKIE)!);

    const stored = await t.prisma.customerSession.findFirstOrThrow();
    expect(stored.tokenHash).not.toBe(browser.cookie(CUSTOMER_COOKIE));
    expect(stored.tokenHash).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('validation and error format', () => {
  it('returns field errors for malformed bodies', async () => {
    const res = await customerBrowser(t, nextIp()).post('/api/c/auth/login', { loginCode: 123 });
    expect(res.status).toBe(400);
    expect(errorCode(res.body)).toBe('VALIDATION_FAILED');
    expect(res.body.error.fields).toHaveProperty('loginCode');
  });

  it('returns the unified format for malformed JSON', async () => {
    const res = await request(t.app.getHttpServer())
      .post('/api/c/auth/login')
      .set('Origin', CUSTOMER_ORIGIN)
      .set('Content-Type', 'application/json')
      .send('{"loginCode":');
    expect(res.status).toBe(400);
    expect(apiErrorBodySchema.safeParse(res.body).success).toBe(true);
  });
});

describe('login codes', () => {
  it('ACC-04: 1000 registrations get 1000 distinct, well-formed codes', async () => {
    const codes: string[] = [];
    const batch = 25;
    for (let i = 0; i < 1000; i += batch) {
      const results = await Promise.all(
        Array.from({ length: batch }, () =>
          customerBrowser(t, nextIp()).post('/api/c/auth/register', {
            nickname: '批量',
            password: STRONG_PASSWORD,
            passwordConfirm: STRONG_PASSWORD,
          }),
        ),
      );
      for (const r of results) {
        expect(r.status).toBe(201);
        codes.push(r.body.loginCode);
      }
    }
    expect(codes).toHaveLength(1000);
    expect(new Set(codes).size).toBe(1000);
    expect(codes.every(isValidLoginCode)).toBe(true);
  }, 180_000);

  it('ACC-05: the database rejects a duplicate login_code inserted directly', async () => {
    const { loginCode } = await registerCustomer(t);
    await expect(
      t.prisma
        .$executeRaw`INSERT INTO customers (id, login_code, password_hash, nickname, password_changed_at, created_at, updated_at)
        VALUES (gen_random_uuid(), ${loginCode}, 'x', 'x', now(), now(), now())`,
    ).rejects.toThrow(/unique|duplicate|login_code/i);
  });

  it('the database rejects malformed login codes', async () => {
    await expect(
      t.prisma
        .$executeRaw`INSERT INTO customers (id, login_code, password_hash, nickname, password_changed_at, created_at, updated_at)
        VALUES (gen_random_uuid(), 'PC-0000000O', 'x', 'x', now(), now(), now())`,
    ).rejects.toThrow();
  });
});

describe('ACC-06: login code collisions are retried', () => {
  let t2: TestApp;
  const queue: string[] = [];

  beforeAll(async () => {
    t2 = await createTestApp({ loginCodes: { generate: () => queue.shift()! } });
  });
  afterAll(async () => {
    await t2.close();
  });

  it('retries until it finds a free code', async () => {
    queue.push('PC-AAAA2222');
    const first = await registerCustomer(t2);
    expect(first.loginCode).toBe('PC-AAAA2222');

    queue.push('PC-AAAA2222', 'PC-AAAA2222', 'PC-BBBB3333');
    const second = await registerCustomer(t2);
    expect(second.loginCode).toBe('PC-BBBB3333');
    expect(queue).toHaveLength(0);
    expect(await t2.prisma.customer.count()).toBe(2);
    expect(await t2.prisma.conversation.count()).toBe(2);
  });

  it('skips a code that appears inside the chosen password', async () => {
    queue.push('PC-CCCC4444', 'PC-DDDD5555');
    const res = await registerCustomer(t2, { password: 'my-cccc4444-garden' });
    expect(res.loginCode).toBe('PC-DDDD5555');
  });
});
