import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { RealtimeHub } from '../src/chat/realtime.hub.js';
import {
  createTestApp,
  customerBrowser,
  nextIp,
  registerCustomer,
  resetDatabase,
  seedAdmin,
  type TestApp,
} from './helpers.js';
import { closeSocket, connectCustomer, waitForMessageNew, type Socket } from './socket-helpers.js';

const CLIENTS = Number(process.env.OPS02_CLIENTS ?? 25);
const DURATION_MS = Number(process.env.OPS02_DURATION_MS ?? 15_000);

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
  await seedAdmin(t);
});

describe('OPS-02: concurrent socket connections (CI smoke)', () => {
  it(
    `sustains ${CLIENTS} customer sockets for ${DURATION_MS}ms without losing pushed messages`,
    async () => {
      const peers: { browser: Awaited<ReturnType<typeof customerBrowser>>; socket: Socket }[] = [];

      try {
        for (let i = 0; i < CLIENTS; i++) {
          const browser = customerBrowser(t, nextIp());
          await registerCustomer(t, { nickname: `并发${i}` }, browser);
          const socket = await connectCustomer(browser, t.port);
          peers.push({ browser, socket });
        }

        const endAt = Date.now() + DURATION_MS;
        let rounds = 0;
        while (Date.now() < endAt) {
          await Promise.all(
            peers.map(async (peer, i) => {
              const text = `r${rounds}-c${i}`;
              const pending = waitForMessageNew(peer.socket, 8000);
              const res = await peer.browser.post('/api/c/messages', {
                clientMessageId: randomUUID(),
                kind: 'text',
                text,
              });
              expect(res.status).toBe(201);
              const msg = await pending;
              expect(msg.text).toBe(text);
            }),
          );
          rounds++;
        }
        console.info(JSON.stringify({ ops02: { clients: CLIENTS, rounds } }));
      } finally {
        await Promise.all(peers.map((p) => closeSocket(p.socket)));
      }
    },
    DURATION_MS + 120_000,
  );
});
