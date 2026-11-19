import { apiErrorBodySchema, CUSTOMER_LIST_PAGE_SIZE } from '@privatechat/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { HOUR_MS, MINUTE_MS } from '../src/common/clock.js';
import {
  type Browser,
  createTestApp,
  CUSTOMER_COOKIE,
  customerBrowser,
  loginAdmin,
  nextIp,
  reauth,
  registerCustomer,
  resetDatabase,
  seedAdmin,
  STRONG_PASSWORD,
  type TestApp,
} from './helpers.js';
import { closeSocket, connectCustomer } from './socket-helpers.js';

let t: TestApp;
let admin: Awaited<ReturnType<typeof seedAdmin>>;
let ops: Browser;

beforeAll(async () => {
  t = await createTestApp();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await resetDatabase(t.prisma);
  admin = await seedAdmin(t);
  ops = await loginAdmin(t, admin);
});

function errorCode(body: unknown): string {
  return apiErrorBodySchema.parse(body).error.code;
}

async function search(q: string): Promise<string[]> {
  const res = await ops.get(`/api/a/customers?q=${encodeURIComponent(q)}`);
  expect(res.status).toBe(200);
  return res.body.items.map((c: { loginCode: string }) => c.loginCode).sort();
}

describe('ACC-11: customer search', () => {
  it('matches phone, real name, nickname and partial login code', async () => {
    const a = await registerCustomer(t, {
      nickname: 'Lucky星',
      realName: '王小明',
      phone: '+1 415-555-0100',
    });
    const b = await registerCustomer(t, {
      nickname: '阿杰',
      realName: '王小明',
      phone: '14155550100',
    });
    const c = await registerCustomer(t, { nickname: 'Tom', realName: '李雷' });

    expect(await search('4155550100')).toEqual([a.loginCode, b.loginCode].sort());
    expect(await search('415 555 0100')).toEqual([a.loginCode, b.loginCode].sort());
    expect(await search('王小明')).toEqual([a.loginCode, b.loginCode].sort());
    expect(await search('小明')).toEqual([a.loginCode, b.loginCode].sort());
    expect(await search('lucky')).toEqual([a.loginCode]);
    expect(await search(c.loginCode.slice(3, 8).toLowerCase())).toContain(c.loginCode);
    expect(await search(c.loginCode.toLowerCase())).toEqual([c.loginCode]);
  });

  it('treats LIKE wildcards literally', async () => {
    await registerCustomer(t, { nickname: '100%满意' });
    await registerCustomer(t, { nickname: '1000' });
    await registerCustomer(t, { nickname: 'a_b' });
    await registerCustomer(t, { nickname: 'axb' });
    expect((await ops.get('/api/a/customers?q=100%25')).body.items).toHaveLength(1);
    expect((await ops.get('/api/a/customers?q=a_b')).body.items).toHaveLength(1);
    expect((await ops.get('/api/a/customers?q=%25')).body.items).toHaveLength(1);
  });

  it('paginates and filters by status', async () => {
    for (let i = 0; i < CUSTOMER_LIST_PAGE_SIZE + 5; i++)
      await registerCustomer(t, { nickname: `客户${i}` });
    const first = await ops.get('/api/a/customers?sort=registered');
    expect(first.body.items).toHaveLength(CUSTOMER_LIST_PAGE_SIZE);
    const second = await ops.get(
      `/api/a/customers?sort=registered&cursor=${first.body.nextCursor}`,
    );
    expect(second.body.items).toHaveLength(5);
    expect(second.body.nextCursor).toBeNull();
    const all = new Set(
      [...first.body.items, ...second.body.items].map((c: { id: string }) => c.id),
    );
    expect(all.size).toBe(CUSTOMER_LIST_PAGE_SIZE + 5);

    expect((await ops.get('/api/a/customers?status=disabled')).body.items).toHaveLength(0);
    expect((await ops.get('/api/a/customers?cursor=-1')).status).toBe(400);
    expect((await ops.get('/api/a/customers?sort=bogus')).status).toBe(400);
  });
});

describe('customer detail and edits', () => {
  it('shows back-office fields and lets the operator edit name and phone', async () => {
    const { customerId } = await registerCustomer(t, { realName: '王小明' });
    const detail = await ops.get(`/api/a/customers/${customerId}`);
    expect(detail.status).toBe(200);
    expect(detail.body.registeredIp).toMatch(/^10\./);
    expect(detail.body.conversationId).toMatch(/^[0-9a-f-]{36}$/);

    const res = await ops.patch(`/api/a/customers/${customerId}`, {
      realName: '王晓明',
      phone: '(647) 555-0199',
    });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ realName: '王晓明', phone: '6475550199' });
    expect((await ops.patch(`/api/a/customers/${customerId}`, {})).status).toBe(400);
    expect(
      (await ops.patch(`/api/a/customers/${customerId}`, { loginCode: 'PC-ZZZZZZZZ' })).status,
    ).toBe(400);

    const audit = await t.prisma.auditLog.findFirstOrThrow({
      where: { action: 'customer.profile_updated' },
    });
    expect(audit.metadata).toEqual({ fields: 'phone,realName' });
  });

  it('returns 404 for unknown or malformed IDs', async () => {
    expect((await ops.get('/api/a/customers/0196f000-0000-7000-8000-000000000000')).status).toBe(
      404,
    );
    expect((await ops.get('/api/a/customers/not-a-uuid')).status).toBe(404);
  });
});

describe('AUTH-15: disable and enable', () => {
  it('signs the customer out; correct password then says disabled, wrong password stays generic', async () => {
    const { browser, customerId, loginCode, password } = await registerCustomer(t);
    const res = await ops.post(`/api/a/customers/${customerId}/disable`, { reason: '核实身份中' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'disabled', disabledReason: '核实身份中' });
    expect((await browser.get('/api/c/me')).status).toBe(401);

    const correct = await customerBrowser(t, nextIp()).post('/api/c/auth/login', {
      loginCode,
      password,
    });
    expect(correct.status).toBe(403);
    expect(errorCode(correct.body)).toBe('ACCOUNT_DISABLED');
    const wrong = await customerBrowser(t, nextIp()).post('/api/c/auth/login', {
      loginCode,
      password: 'wrong-password-1',
    });
    expect(errorCode(wrong.body)).toBe('AUTH_INVALID_CREDENTIALS');

    expect((await ops.post(`/api/a/customers/${customerId}/enable`)).body.status).toBe('active');
    expect(
      (await customerBrowser(t, nextIp()).post('/api/c/auth/login', { loginCode, password }))
        .status,
    ).toBe(200);
  });
});

describe('AUTH-13: temporary password', () => {
  it('signs out all devices and forces a password change', async () => {
    const { browser, customerId, loginCode } = await registerCustomer(t);
    expect((await ops.post(`/api/a/customers/${customerId}/password-reset`)).status).toBe(200);
    t.clock.advance(11 * MINUTE_MS);
    const stale = await ops.post(`/api/a/customers/${customerId}/password-reset`);
    expect(errorCode(stale.body)).toBe('ADMIN_REAUTH_REQUIRED');

    await reauth(t, ops, admin.totpSecret);
    const reset = await ops.post(`/api/a/customers/${customerId}/password-reset`);
    const temporaryPassword: string = reset.body.temporaryPassword;
    expect(temporaryPassword).toHaveLength(12);
    expect((await browser.get('/api/c/me')).status).toBe(401);

    const device = customerBrowser(t, nextIp());
    const login = await device.post('/api/c/auth/login', {
      loginCode,
      password: temporaryPassword,
    });
    expect(login.status).toBe(200);
    expect(login.body.mustChangePassword).toBe(true);
    expect((await device.get('/api/c/me')).status).toBe(200);
    expect((await device.get('/api/c/me/sessions')).status).toBe(403);
    expect(errorCode((await device.patch('/api/c/me', { nickname: 'x' })).body)).toBe(
      'AUTH_PASSWORD_CHANGE_REQUIRED',
    );

    const newPassword = 'harbor-violet-stone-58';
    const changed = await device.post('/api/c/me/password', {
      newPassword,
      newPasswordConfirm: newPassword,
    });
    expect(changed.status).toBe(200);
    expect(changed.body.mustChangePassword).toBe(false);
    expect((await device.get('/api/c/me/sessions')).status).toBe(200);

    const logs = await t.prisma.auditLog.findMany();
    const serialized = JSON.stringify(logs, (_, v) => (typeof v === 'bigint' ? v.toString() : v));
    expect(serialized).not.toContain(temporaryPassword);
    expect(logs.some((l) => l.action === 'customer.password_reset')).toBe(true);
  });
});

describe('AUTH-14: recovery links', () => {
  async function createLink(customerId: string): Promise<string> {
    await reauth(t, ops, admin.totpSecret);
    const res = await ops.post(`/api/a/customers/${customerId}/recovery-links`);
    expect(res.status).toBe(201);
    expect(res.body.url.startsWith('http://chat.test/chat/recover#')).toBe(true);
    return res.body.url.split('#')[1];
  }

  it('works once, signs out old devices and logs in the current one', async () => {
    const { browser, customerId, loginCode } = await registerCustomer(t);
    const token = await createLink(customerId);
    const stored = await t.prisma.customerRecoveryToken.findFirstOrThrow();
    expect(stored.tokenHash).not.toBe(token);

    const device = customerBrowser(t, nextIp());
    expect((await device.post('/api/c/auth/recovery/verify', { token })).status).toBe(204);
    const newPassword = 'harbor-violet-stone-58';
    const done = await device.post('/api/c/auth/recovery/complete', {
      token,
      newPassword,
      newPasswordConfirm: newPassword,
    });
    expect(done.status).toBe(200);
    expect(device.cookie(CUSTOMER_COOKIE)).toBeTruthy();
    expect((await device.get('/api/c/me')).body.loginCode).toBe(loginCode);
    expect((await browser.get('/api/c/me')).status).toBe(401);

    const again = await customerBrowser(t, nextIp()).post('/api/c/auth/recovery/complete', {
      token,
      newPassword: 'another-violet-stone-9',
      newPasswordConfirm: 'another-violet-stone-9',
    });
    expect(errorCode(again.body)).toBe('RECOVERY_LINK_INVALID');
  });

  it('expires after 24 hours and is replaced by a newer link', async () => {
    const { customerId } = await registerCustomer(t);
    const old = await createLink(customerId);
    const fresh = await createLink(customerId);
    const device = customerBrowser(t, nextIp());
    expect(errorCode((await device.post('/api/c/auth/recovery/verify', { token: old })).body)).toBe(
      'RECOVERY_LINK_INVALID',
    );
    expect((await device.post('/api/c/auth/recovery/verify', { token: fresh })).status).toBe(204);
    t.clock.advance(24 * HOUR_MS + 1000);
    expect((await device.post('/api/c/auth/recovery/verify', { token: fresh })).status).toBe(400);
  });

  it('rate-limits token guessing per IP', async () => {
    const device = customerBrowser(t, nextIp());
    for (let i = 0; i < 5; i++) {
      expect(
        (await device.post('/api/c/auth/recovery/verify', { token: `guess-${i}` })).status,
      ).toBe(400);
    }
    expect((await device.post('/api/c/auth/recovery/verify', { token: 'guess-x' })).status).toBe(
      429,
    );
  });
});

describe('ACC-16..20: account deletion', () => {
  it('ACC-18: requires re-authentication and the matching login code', async () => {
    const { customerId, loginCode } = await registerCustomer(t);
    t.clock.advance(11 * MINUTE_MS);
    const noReauth = await ops.post(`/api/a/customers/${customerId}/delete`, {
      confirmLoginCode: loginCode,
    });
    expect(errorCode(noReauth.body)).toBe('ADMIN_REAUTH_REQUIRED');
    await reauth(t, ops, admin.totpSecret);
    const mismatch = await ops.post(`/api/a/customers/${customerId}/delete`, {
      confirmLoginCode: 'PC-ZZZZZZZZ',
    });
    expect(mismatch.status).toBe(400);
    expect((await t.prisma.customer.findUniqueOrThrow({ where: { id: customerId } })).status).toBe(
      'active',
    );
  });

  it('ACC-16/17/19/20: deleted accounts are gone for the customer and read-only for the operator', async () => {
    const { browser, customerId, loginCode, password } = await registerCustomer(t);
    const oldCookie = browser.cookie(CUSTOMER_COOKIE)!;
    await reauth(t, ops, admin.totpSecret);
    const res = await ops.post(`/api/a/customers/${customerId}/delete`, {
      confirmLoginCode: loginCode.toLowerCase(),
    });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('deleted');

    // ACC-16：客户端
    browser.setCookie(CUSTOMER_COOKIE, oldCookie);
    expect((await browser.get('/api/c/me')).status).toBe(401);
    const login = await customerBrowser(t, nextIp()).post('/api/c/auth/login', {
      loginCode,
      password,
    });
    const unknown = await customerBrowser(t, nextIp()).post('/api/c/auth/login', {
      loginCode: 'PC-ZZZZZZZZ',
      password,
    });
    expect(login.status).toBe(401);
    expect(login.body).toEqual(unknown.body);

    // ACC-17：运营者端仍可查看，所有修改被拒绝
    expect((await ops.get(`/api/a/customers/${customerId}`)).body.deletedAt).toBeTruthy();
    expect((await ops.get('/api/a/customers?status=deleted')).body.items).toHaveLength(1);
    expect((await ops.get('/api/a/customers')).body.items).toHaveLength(0);
    for (const [method, path] of [
      ['post', 'enable'],
      ['post', 'disable'],
      ['post', 'password-reset'],
      ['post', 'recovery-links'],
      ['patch', ''],
    ] as const) {
      const r = await ops.send(method, `/api/a/customers/${customerId}${path ? `/${path}` : ''}`, {
        nickname: 'x',
      });
      expect(r.status, path).toBe(409);
      expect(errorCode(r.body)).toBe('ACCOUNT_DELETED');
    }

    // ACC-19：编号不会被复用，数据库层面也拒绝
    await expect(
      t.prisma
        .$executeRaw`INSERT INTO customers (id, login_code, password_hash, nickname, password_changed_at, created_at, updated_at)
        VALUES (gen_random_uuid(), ${loginCode}, 'x', 'x', now(), now(), now())`,
    ).rejects.toThrow();

    // ACC-20：重新注册得到新编号和新的空白会话
    const again = await registerCustomer(t);
    expect(again.loginCode).not.toBe(loginCode);
    const conversations = await t.prisma.conversation.findMany({
      where: { customerId: again.customerId },
    });
    expect(conversations).toHaveLength(1);
    expect(conversations[0]!.lastSeq).toBe(0n);
  });
});

describe('ADM-05: revoke device invalidates live session', () => {
  it('revoked device cannot call customer API while socket may still be open', async () => {
    const { browser, customerId } = await registerCustomer(t);
    const socket = await connectCustomer(browser, t.port);
    const list = await ops.get(`/api/a/customers/${customerId}/sessions`);
    expect(list.body).toHaveLength(1);
    expect(
      (await ops.delete(`/api/a/customers/${customerId}/sessions/${list.body[0].id}`)).status,
    ).toBe(204);
    expect((await browser.get('/api/c/me')).status).toBe(401);
    await closeSocket(socket);
  });
});

describe('customer sessions (operator view)', () => {
  it('lists, revokes one and revokes all', async () => {
    const { browser, customerId, loginCode, password } = await registerCustomer(t);
    const other = customerBrowser(t, nextIp());
    await other.post('/api/c/auth/login', { loginCode, password });

    const list = await ops.get(`/api/a/customers/${customerId}/sessions`);
    expect(list.body).toHaveLength(2);
    expect(list.body[0].lastIp).toMatch(/^10\./);

    expect(
      (await ops.delete(`/api/a/customers/${customerId}/sessions/${list.body[0].id}`)).status,
    ).toBe(204);
    expect(
      (await ops.delete(`/api/a/customers/${customerId}/sessions/${list.body[0].id}`)).status,
    ).toBe(404);

    t.clock.advance(11 * MINUTE_MS);
    expect((await ops.delete(`/api/a/customers/${customerId}/sessions`)).status).toBe(403);
    await reauth(t, ops, admin.totpSecret);
    const all = await ops.delete(`/api/a/customers/${customerId}/sessions`);
    expect(all.body).toEqual({ revoked: 1 });
    expect((await browser.get('/api/c/me')).status).toBe(401);
    expect((await other.get('/api/c/me')).status).toBe(401);
  });

  it('cannot revoke a session that belongs to a different customer', async () => {
    const a = await registerCustomer(t);
    const b = await registerCustomer(t);
    const bSession = await t.prisma.customerSession.findFirstOrThrow({
      where: { customerId: b.customerId },
    });
    expect(
      (await ops.delete(`/api/a/customers/${a.customerId}/sessions/${bSession.id}`)).status,
    ).toBe(404);
    expect((await b.browser.get('/api/c/me')).status).toBe(200);
  });
});

describe('ADM-03: unread filter and sort', () => {
  it('lists only customers with admin unread when unreadOnly=true', async () => {
    const a = await registerCustomer(t, { nickname: '未读甲' });
    const b = await registerCustomer(t, { nickname: '安静乙' });
    const custA = customerBrowser(t, nextIp());
    await custA.post('/api/c/auth/login', {
      loginCode: a.loginCode,
      password: STRONG_PASSWORD,
      timezone: 'UTC',
    });
    expect(
      (
        await custA.post('/api/c/messages', {
          clientMessageId: crypto.randomUUID(),
          kind: 'text',
          text: 'hello',
        })
      ).status,
    ).toBe(201);

    const unreadList = await ops.get('/api/a/customers?unreadOnly=true');
    const ids = unreadList.body.items.map((c: { id: string }) => c.id);
    expect(ids).toContain(a.customerId);
    expect(ids).not.toContain(b.customerId);

    const byMsg = await ops.get('/api/a/customers?sort=lastMessage');
    expect(byMsg.body.items[0]?.id).toBe(a.customerId);
  });
});

describe('ADM-04: internal notes', () => {
  it('supports CRUD and is invisible to customer APIs', async () => {
    const { customerId, loginCode } = await registerCustomer(t);
    const created = await ops.post(`/api/a/customers/${customerId}/notes`, {
      content: 'VIP 客户',
    });
    expect(created.status).toBe(201);
    const noteId: string = created.body.id;
    expect((await ops.get(`/api/a/customers/${customerId}/notes`)).body).toHaveLength(1);

    const patched = await ops.patch(`/api/a/customers/${customerId}/notes/${noteId}`, {
      content: 'VIP 客户（已更新）',
    });
    expect(patched.body.content).toBe('VIP 客户（已更新）');

    expect((await ops.delete(`/api/a/customers/${customerId}/notes/${noteId}`)).status).toBe(204);
    expect((await ops.get(`/api/a/customers/${customerId}/notes`)).body).toHaveLength(0);

    const cust = customerBrowser(t, nextIp());
    expect((await cust.get('/api/c/me')).status).toBe(401);
    await cust.post('/api/c/auth/login', {
      loginCode,
      password: STRONG_PASSWORD,
      timezone: 'UTC',
    });
    const paths = ['/api/c/me', '/api/c/conversation', '/api/c/messages?limit=5'];
    for (const path of paths) {
      const text = JSON.stringify((await cust.get(path)).body);
      expect(text).not.toContain('VIP');
      expect(text).not.toContain('note');
    }
  });
});

describe('AUTH-08/18: registration switch and audit log', () => {
  it('toggles registration and records every sensitive action without secrets', async () => {
    expect((await ops.put('/api/a/settings/registration', { open: false })).body).toEqual({
      open: false,
    });
    const closed = await customerBrowser(t, nextIp()).post('/api/c/auth/register', {
      nickname: 'x',
      password: STRONG_PASSWORD,
      passwordConfirm: STRONG_PASSWORD,
    });
    expect(errorCode(closed.body)).toBe('REGISTRATION_CLOSED');
    await ops.put('/api/a/settings/registration', { open: true });
    expect((await ops.get('/api/a/settings/registration')).body).toEqual({ open: true });

    const { customerId } = await registerCustomer(t);
    await ops.post(`/api/a/customers/${customerId}/disable`, {});
    await ops.post(`/api/a/customers/${customerId}/enable`);
    await reauth(t, ops, admin.totpSecret);
    const reset = await ops.post(`/api/a/customers/${customerId}/password-reset`);
    const link = await ops.post(`/api/a/customers/${customerId}/recovery-links`);
    await ops.delete(`/api/a/customers/${customerId}/sessions`);

    const logs = await ops.get('/api/a/audit-logs');
    expect(logs.status).toBe(200);
    const actions = logs.body.items.map((l: { action: string }) => l.action);
    for (const action of [
      'settings.registration_closed',
      'settings.registration_opened',
      'customer.disabled',
      'customer.enabled',
      'customer.password_reset',
      'customer.recovery_link_created',
      'customer.sessions_revoked_all',
      'customer.registered',
      'admin.login',
    ]) {
      expect(actions, action).toContain(action);
    }
    const text = JSON.stringify(logs.body);
    expect(text).not.toContain(reset.body.temporaryPassword);
    expect(text).not.toContain(link.body.url.split('#')[1]);

    const filtered = await ops.get(
      `/api/a/audit-logs?targetId=${customerId}&action=customer.disabled`,
    );
    expect(filtered.body.items).toHaveLength(1);
    expect((await ops.get('/api/a/audit-logs?cursor=abc')).status).toBe(400);
  });

  it('paginates the audit log by id', async () => {
    for (let i = 0; i < 60; i++) {
      await t.prisma.auditLog.create({
        data: { actorType: 'system', action: `test.${i}`, createdAt: t.clock.now() },
      });
    }
    const first = await ops.get('/api/a/audit-logs');
    expect(first.body.items).toHaveLength(50);
    const second = await ops.get(`/api/a/audit-logs?cursor=${first.body.nextCursor}`);
    expect(second.body.nextCursor).toBeNull();
    expect(first.body.items.length + second.body.items.length).toBe(61);
  });
});
