import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { RealtimeHub } from '../src/chat/realtime.hub.js';
import { createTestApp, registerCustomer, resetDatabase, type TestApp } from './helpers.js';
import { closeSocket, connectCustomerPolling, waitForMessageNew } from './socket-helpers.js';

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

describe('NET-04: WebSocket blocked falls back to HTTP long polling', () => {
  it('delivers message:new over polling transport only', async () => {
    const { browser } = await registerCustomer(t);
    const socket = await connectCustomerPolling(browser, t.port);
    expect(socket.io.engine.transport.name).toBe('polling');

    const pending = waitForMessageNew(socket);
    const text = 'polling ok';
    const res = await browser.post('/api/c/messages', {
      clientMessageId: randomUUID(),
      kind: 'text',
      text,
    });
    expect(res.status).toBe(201);
    const msg = await pending;
    expect(msg.text).toBe(text);
    await closeSocket(socket);
  });
});
