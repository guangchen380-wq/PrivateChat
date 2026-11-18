import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { RealtimeHub } from '../src/chat/realtime.hub.js';
import { createTestApp, registerCustomer, resetDatabase, type TestApp } from './helpers.js';
import { closeSocket, connectCustomer, waitForMessageNew } from './socket-helpers.js';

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

describe('MSG-01/02: persist then push, idempotent send', () => {
  it('persists before push and deduplicates clientMessageId', async () => {
    const { browser } = await registerCustomer(t);

    const customerSocket = await connectCustomer(browser, t.port);
    const pending = waitForMessageNew(customerSocket);
    const id = randomUUID();
    const text = '你好';
    const res = await browser.post('/api/c/messages', { clientMessageId: id, kind: 'text', text });
    expect(res.status).toBe(201);
    const pushed = await pending;
    const row = await t.prisma.message.findFirstOrThrow({ where: { clientMessageId: id } });
    expect(pushed.seq).toBe(row.seq.toString());
    expect(pushed.text).toBe(text);

    for (let i = 0; i < 4; i++) {
      const again = await browser.post('/api/c/messages', {
        clientMessageId: id,
        kind: 'text',
        text,
      });
      expect(again.status).toBe(200);
      expect(again.body.seq).toBe(pushed.seq);
    }
    expect(await t.prisma.message.count({ where: { clientMessageId: id } })).toBe(1);
    await closeSocket(customerSocket);
  });
});

describe('ISO-06: socket isolation', () => {
  it('customer A socket does not receive B conversation events', async () => {
    const a = await registerCustomer(t, { nickname: 'A' });
    const b = await registerCustomer(t, { nickname: 'B' });
    const socketA = await connectCustomer(a.browser, t.port);
    let seen = 0;
    socketA.on('message:new', () => {
      seen++;
    });
    expect(
      (
        await b.browser.post('/api/c/messages', {
          clientMessageId: randomUUID(),
          kind: 'text',
          text: '属于B',
        })
      ).status,
    ).toBe(201);
    await new Promise((r) => setTimeout(r, 300));
    expect(seen).toBe(0);
    await closeSocket(socketA);
  });
});
