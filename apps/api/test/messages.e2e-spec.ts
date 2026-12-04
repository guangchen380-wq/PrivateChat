import { randomUUID } from 'node:crypto';
import { TEXT_MESSAGE_MAX_LENGTH } from '@privatechat/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { RealtimeHub } from '../src/chat/realtime.hub.js';
import {
  type Browser,
  createTestApp,
  loginAdmin,
  registerCustomer,
  resetDatabase,
  seedAdmin,
  type TestApp,
} from './helpers.js';
import { closeSocket, connectAdmin, emitAck } from './socket-helpers.js';

let t: TestApp;

beforeAll(async () => {
  t = await createTestApp();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  t.app.get(RealtimeHub).disconnectAllForTest();
  await resetDatabase(t.prisma);
});

async function customerSend(browser: Browser, text: string, clientMessageId = randomUUID()) {
  return browser.post('/api/c/messages', { clientMessageId, kind: 'text', text });
}

async function adminSend(
  ops: Browser,
  conversationId: string,
  text: string,
  clientMessageId = randomUUID(),
) {
  return ops.post(`/api/a/conversations/${conversationId}/messages`, {
    clientMessageId,
    kind: 'text',
    text,
  });
}

describe('MSG-04/08/12/13', () => {
  it('sync after offline messages, unread counts, admin first contact and disabled send', async () => {
    const customer = await registerCustomer(t);
    const admin = await seedAdmin(t);
    const ops = await loginAdmin(t, admin);
    const conv = await t.prisma.conversation.findFirstOrThrow();

    for (let i = 0; i < 3; i++) {
      expect((await customerSend(customer.browser, `消息${i + 1}`)).status).toBe(201);
    }
    const detail = await ops.get(`/api/a/conversations/${conv.id}`);
    expect(detail.body.unreadCount).toBe(3);

    const adminSocket = await connectAdmin(ops, t.port);
    const joinAck = await emitAck<{ ok: boolean; error?: string }>(
      adminSocket,
      'conversation:join',
      {
        conversationId: conv.id,
      },
    );
    expect(joinAck.ok, joinAck.error).toBe(true);
    const readAck = await emitAck<{ ok: boolean; error?: string }>(adminSocket, 'message:read', {
      conversationId: conv.id,
      seq: '3',
    });
    expect(readAck.ok, readAck.error).toBe(true);
    const read = await ops.get(`/api/a/conversations/${conv.id}`);
    expect(read.body.unreadCount).toBe(0);
    await closeSocket(adminSocket);

    for (let i = 0; i < 2; i++) {
      expect((await customerSend(customer.browser, `再发${i + 1}`)).status).toBe(201);
    }
    expect((await ops.get(`/api/a/conversations/${conv.id}`)).body.unreadCount).toBe(2);
    expect(
      (
        await ops.post(`/api/a/conversations/${conv.id}/viewing`, { viewing: true })
      ).status,
    ).toBe(204);
    expect(
      (await ops.post(`/api/a/conversations/${conv.id}/read`, { seq: '5' })).status,
    ).toBe(204);
    expect((await ops.get(`/api/a/conversations/${conv.id}`)).body.unreadCount).toBe(0);

    const adminMsgs = await adminSend(ops, conv.id, '运营者主动联系');
    expect(adminMsgs.status).toBe(201);

    const customerSync = await customer.browser.get('/api/c/sync?afterSeq=0');
    expect(customerSync.body.items.some((m: { text: string }) => m.text === '运营者主动联系')).toBe(
      true,
    );

    await ops.post(`/api/a/customers/${customer.customerId}/disable`, {});
    const blocked = await adminSend(ops, conv.id, '不应发送');
    expect(blocked.status).toBe(403);

    const history = await ops.get(`/api/a/conversations/${conv.id}/messages`);
    expect(history.body.items.length).toBeGreaterThan(0);
  });
});

describe('MSG-09: viewing conversation', () => {
  it('does not increase admin unread while admin is viewing', async () => {
    const { browser } = await registerCustomer(t);
    const admin = await seedAdmin(t);
    const ops = await loginAdmin(t, admin);
    const conv = await t.prisma.conversation.findFirstOrThrow();
    const adminSocket = await connectAdmin(ops, t.port);
    const joinAck = await emitAck<{ ok: boolean; error?: string }>(
      adminSocket,
      'conversation:join',
      {
        conversationId: conv.id,
      },
    );
    expect(joinAck.ok, joinAck.error).toBe(true);
    const viewingAck = await emitAck<{ ok: boolean; error?: string }>(
      adminSocket,
      'conversation:viewing',
      {
        viewing: true,
        conversationId: conv.id,
      },
    );
    expect(viewingAck.ok, viewingAck.error).toBe(true);

    expect((await customerSend(browser, '实时消息')).status).toBe(201);
    const detail = await ops.get(`/api/a/conversations/${conv.id}`);
    expect(detail.body.unreadCount).toBe(0);
    await closeSocket(adminSocket);
  });
});

describe('MSG-03: consecutive seq under concurrency', () => {
  it('assigns seq 1..200 uniquely', async () => {
    const { browser } = await registerCustomer(t);
    const conv = await t.prisma.conversation.findFirstOrThrow();
    const results = await Promise.all(
      Array.from({ length: 200 }, (_, i) => customerSend(browser, `m${i}`)),
    );
    expect(results.every((r) => r.status === 201)).toBe(true);
    const seqs = (
      await t.prisma.message.findMany({
        where: { conversationId: conv.id },
        orderBy: { seq: 'asc' },
      })
    ).map((m) => Number(m.seq));
    expect(seqs).toEqual(Array.from({ length: 200 }, (_, i) => i + 1));
  }, 120_000);
});

describe('MSG-10/11: history pagination and text limits', () => {
  it('pages 1000 messages by 30', async () => {
    const { browser } = await registerCustomer(t);
    for (let i = 0; i < 1000; i++) {
      const res = await customerSend(browser, `p${i}`);
      expect(res.status, `i=${i}`).toBe(201);
    }
    const seen = new Set<string>();
    let before: string | undefined;
    let pages = 0;
    while (pages < 40) {
      const q = before ? `?beforeSeq=${before}&limit=30` : '?limit=30';
      const res = await browser.get(`/api/c/messages${q}`);
      expect(res.status).toBe(200);
      for (const item of res.body.items as { seq: string }[]) {
        expect(seen.has(item.seq)).toBe(false);
        seen.add(item.seq);
      }
      if (!res.body.nextBeforeSeq) break;
      before = res.body.nextBeforeSeq;
      pages++;
    }
    expect(seen.size).toBe(1000);
  }, 300_000);

  it('enforces length and blank rules', async () => {
    const { browser } = await registerCustomer(t);
    const ok = await customerSend(browser, 'a'.repeat(TEXT_MESSAGE_MAX_LENGTH));
    expect(ok.status).toBe(201);
    const tooLong = await customerSend(browser, 'a'.repeat(TEXT_MESSAGE_MAX_LENGTH + 1));
    expect(tooLong.status).toBe(400);
    const blank = await customerSend(browser, '   ');
    expect(blank.status).toBe(400);
  });
});
