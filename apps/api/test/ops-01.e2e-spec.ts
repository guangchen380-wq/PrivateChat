import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PasswordHasher } from '../src/security/password-hasher.service.js';
import { createTestApp, loginAdmin, resetDatabase, seedAdmin, type TestApp } from './helpers.js';
import { seedScaleData } from './scale-seed.js';

const CUSTOMERS = Number(process.env.OPS01_CUSTOMERS ?? 80);
const MESSAGES = Number(process.env.OPS01_MESSAGES ?? 15);
const MAX_MS = Number(process.env.OPS01_MAX_MS ?? 300);

let t: TestApp;
let admin: Awaited<ReturnType<typeof seedAdmin>>;

beforeAll(async () => {
  t = await createTestApp();
  await resetDatabase(t.prisma);
  admin = await seedAdmin(t);
  const hasher = t.app.get(PasswordHasher);
  await seedScaleData(t.prisma, hasher, {
    customers: CUSTOMERS,
    messagesPerCustomer: MESSAGES,
    now: t.clock.now(),
  });
}, 1_800_000);

afterAll(async () => {
  await t.close();
});

function elapsedMs(start: bigint): number {
  return Number(process.hrtime.bigint() - start) / 1e6;
}

describe('OPS-01: 500-customer scale (configurable)', () => {
  it(`list, search and pagination respond within ${MAX_MS}ms (${CUSTOMERS} customers, ${MESSAGES} msgs each)`, async () => {
    const ops = await loginAdmin(t, admin);

    const listStart = process.hrtime.bigint();
    const list = await ops.get('/api/a/customers?sort=lastMessage');
    expect(list.status).toBe(200);
    expect(list.body.items.length).toBeGreaterThan(0);
    const listMs = elapsedMs(listStart);
    expect(listMs).toBeLessThan(MAX_MS);

    const searchStart = process.hrtime.bigint();
    const search = await ops.get('/api/a/customers?q=客户1');
    expect(search.status).toBe(200);
    expect(search.body.items.length).toBeGreaterThan(0);
    const searchMs = elapsedMs(searchStart);
    expect(searchMs).toBeLessThan(MAX_MS);

    const pageStart = process.hrtime.bigint();
    const page2 = await ops.get(`/api/a/customers?cursor=${list.body.nextCursor ?? '50'}`);
    expect(page2.status).toBe(200);
    const pageMs = elapsedMs(pageStart);
    expect(pageMs).toBeLessThan(MAX_MS);

    // 便于 Phase 9 报告记录实测数据
    console.info(
      JSON.stringify({
        ops01: {
          customers: CUSTOMERS,
          messagesPerCustomer: MESSAGES,
          listMs: Math.round(listMs),
          searchMs: Math.round(searchMs),
          pageMs: Math.round(pageMs),
        },
      }),
    );
  }, 120_000);
});
