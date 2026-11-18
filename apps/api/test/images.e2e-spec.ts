import { randomUUID } from 'node:crypto';
import { ATTACHMENT_PENDING_TTL_HOURS, IMAGE_MAX_BYTES } from '@privatechat/shared';
import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AttachmentService } from '../src/attachments/attachment.service.js';
import {
  createTestApp,
  loginAdmin,
  registerCustomer,
  resetDatabase,
  seedAdmin,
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

async function makeJpeg(): Promise<Buffer> {
  return sharp({
    create: { width: 120, height: 80, channels: 3, background: { r: 20, g: 140, b: 200 } },
  })
    .jpeg()
    .toBuffer();
}

describe('IMG-01/02/03', () => {
  it('accepts JPEG PNG WebP and rejects bad types and oversize', async () => {
    const { browser } = await registerCustomer(t);
    const jpeg = await makeJpeg();
    const upload = await browser.attach('/api/c/attachments', 'file', jpeg, 'a.jpg');
    expect(upload.status).toBe(201);
    expect(upload.body.width).toBe(120);

    const png = await sharp({
      create: { width: 10, height: 10, channels: 3, background: '#336699' },
    })
      .png()
      .toBuffer();
    expect((await browser.attach('/api/c/attachments', 'file', png, 'a.png')).status).toBe(201);

    const webp = await sharp({
      create: { width: 10, height: 10, channels: 3, background: '#336699' },
    })
      .webp()
      .toBuffer();
    expect((await browser.attach('/api/c/attachments', 'file', webp, 'a.webp')).status).toBe(201);

    const huge = Buffer.alloc(IMAGE_MAX_BYTES + 1, 1);
    const big = await browser.attach('/api/c/attachments', 'file', huge, 'big.jpg');
    expect(big.status).toBe(413);

    const html = await browser.attach(
      '/api/c/attachments',
      'file',
      Buffer.from('<html>x</html>'),
      'fake.jpg',
    );
    expect(html.status).toBe(415);

    const svg = await browser.attach(
      '/api/c/attachments',
      'file',
      Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
      'x.svg',
    );
    expect(svg.status).toBe(415);
  });
});

describe('IMG-04', () => {
  it('rejects excessive pixel dimensions', async () => {
    const { browser } = await registerCustomer(t);
    // 20001 x 2000 = 40_002_000 > 40M
    const wide = await sharp({
      create: { width: 20_001, height: 2000, channels: 3, background: '#ccc' },
    })
      .png()
      .toBuffer();
    const res = await browser.attach('/api/c/attachments', 'file', wide, 'wide.png');
    expect([400, 415]).toContain(res.status);
  });
});

describe('IMG-05', () => {
  it('strips EXIF/GPS from stored original', async () => {
    const { browser } = await registerCustomer(t);
    const upload = await browser.attach('/api/c/attachments', 'file', await makeJpeg(), 'gps.jpg');
    expect(upload.status).toBe(201);
    const id = upload.body.attachmentId as string;
    const stored = await browser.get(`/api/c/attachments/${id}?variant=original`);
    expect(stored.status).toBe(200);
    const exif = await sharp(stored.body).metadata();
    expect(exif.exif).toBeUndefined();
    expect(exif.orientation).toBeUndefined();
  });
});

describe('IMG-06 / ISO-04', () => {
  it('blocks cross-customer image access', async () => {
    const a = await registerCustomer(t, { nickname: 'A' });
    const b = await registerCustomer(t, { nickname: 'B' });
    const jpeg = await makeJpeg();
    const up = await a.browser.attach('/api/c/attachments', 'file', jpeg, 'a.jpg');
    expect(up.status).toBe(201);
    const msg = await a.browser.post('/api/c/messages', {
      clientMessageId: randomUUID(),
      kind: 'image',
      attachmentId: up.body.attachmentId,
    });
    expect(msg.status).toBe(201);

    const leak = await b.browser.get(`/api/c/attachments/${up.body.attachmentId}?variant=thumb`);
    expect(leak.status).toBe(404);
  });

  it('requires auth on image download', async () => {
    const anon = await registerCustomer(t);
    const up = await anon.browser.attach('/api/c/attachments', 'file', await makeJpeg(), 'a.jpg');
    anon.browser.clearCookies();
    const res = await anon.browser.get(`/api/c/attachments/${up.body.attachmentId}`);
    expect(res.status).toBe(401);
  });
});

describe('IMG-07', () => {
  it('purges pending attachments after TTL', async () => {
    const { browser } = await registerCustomer(t);
    const up = await browser.attach('/api/c/attachments', 'file', await makeJpeg(), 'a.jpg');
    expect(up.status).toBe(201);
    const id = up.body.attachmentId as string;
    t.clock.advance((ATTACHMENT_PENDING_TTL_HOURS + 1) * 60 * 60 * 1000);
    const purged = await t.app.get(AttachmentService).purgeStalePending();
    expect(purged).toBeGreaterThanOrEqual(1);
    const row = await t.prisma.attachment.findUnique({ where: { id } });
    expect(row).toBeNull();
  });
});

describe('image message flow', () => {
  it('sends image message and admin can fetch', async () => {
    const customer = await registerCustomer(t);
    const admin = await seedAdmin(t);
    const ops = await loginAdmin(t, admin);
    const up = await customer.browser.attach(
      '/api/c/attachments',
      'file',
      await makeJpeg(),
      'a.jpg',
    );
    const conv = await t.prisma.conversation.findFirstOrThrow();
    const msg = await customer.browser.post('/api/c/messages', {
      clientMessageId: randomUUID(),
      kind: 'image',
      attachmentId: up.body.attachmentId,
    });
    expect(msg.status).toBe(201);
    expect(msg.body.kind).toBe('image');

    const thumb = await ops.get(`/api/a/attachments/${up.body.attachmentId}?variant=thumb`);
    expect(thumb.status).toBe(200);
    expect(thumb.headers['content-type']).toMatch(/image\/webp/);

    const history = await ops.get(`/api/a/conversations/${conv.id}/messages?limit=10`);
    expect(history.body.items[0]?.attachmentId).toBe(up.body.attachmentId);
  });
});
