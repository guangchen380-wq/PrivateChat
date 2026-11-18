import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request, { type Response } from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/bootstrap.js';
import { SocketIoAdapter } from '../src/chat/socket-io.adapter.js';
import { APP_CONFIG } from '../src/config/config.module.js';
import type { AppConfig } from '../src/config/env.schema.js';
import { Clock } from '../src/common/clock.js';
import { ADMIN_COOKIE, CUSTOMER_COOKIE } from '../src/common/http.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { LoginCodeGenerator } from '../src/security/login-code.generator.js';
import { PasswordHasher } from '../src/security/password-hasher.service.js';
import { encryptSecret } from '../src/security/secret-box.js';
import { generateTotpSecret, hotp, totpStep } from '../src/security/totp.js';

export const CUSTOMER_ORIGIN = 'http://chat.test';
export const ADMIN_ORIGIN = 'http://admin.test';
export const TEST_TOTP_KEY = Buffer.alloc(32, 7);

/** 可手动拨动的时钟，用于测试锁定、过期、闲置超时。 */
export class FakeClock extends Clock {
  private current = Date.now();

  override now(): Date {
    return new Date(this.current);
  }

  advance(ms: number): void {
    this.current += ms;
  }
}

export interface TestApp {
  app: NestExpressApplication;
  clock: FakeClock;
  prisma: PrismaService;
  /** E2E Socket.IO 客户端连接用（createTestApp 内 listen(0) 分配） */
  port: number;
  close(): Promise<void>;
}

export async function createTestApp(
  options: { loginCodes?: LoginCodeGenerator } = {},
): Promise<TestApp> {
  const clock = new FakeClock();
  let builder = Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(Clock)
    .useValue(clock);
  if (options.loginCodes) {
    builder = builder.overrideProvider(LoginCodeGenerator).useValue(options.loginCodes);
  }
  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({ bufferLogs: true });
  app.useWebSocketAdapter(new SocketIoAdapter(app, app.get<AppConfig>(APP_CONFIG)));
  configureApp(app);
  await app.init();
  await app.listen(0, '127.0.0.1');
  const addr = app.getHttpServer().address();
  const port = typeof addr === 'object' && addr && 'port' in addr ? addr.port : 3000;
  const prisma = app.get(PrismaService);
  return { app, clock, prisma, port, close: () => app.close() };
}

/** 清空所有业务表（只在测试库上执行，库名在 setup-e2e 中已校验）。 */
export async function resetDatabase(prisma: PrismaService): Promise<void> {
  const rows = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables
    WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (rows.length === 0) return;
  const tables = rows.map((r) => `"public"."${r.tablename}"`).join(', ');
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables} RESTART IDENTITY CASCADE`);
}

type Method = 'get' | 'post' | 'patch' | 'put' | 'delete';

/**
 * 模拟一个浏览器：带固定的 Origin 和客户端 IP，保存服务端下发的会话 Cookie。
 * __Host- Cookie 带 Secure 属性，supertest 在 http 下不会自动回传，因此手动管理。
 */
export class Browser {
  private cookies = new Map<string, string>();

  constructor(
    private readonly app: NestExpressApplication,
    readonly origin: string,
    readonly ip = '203.0.113.10',
    readonly userAgent = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  ) {}

  get cookieHeader(): string {
    return [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
  }

  cookie(name: string): string | undefined {
    return this.cookies.get(name);
  }

  setCookie(name: string, value: string): void {
    this.cookies.set(name, value);
  }

  clearCookies(): void {
    this.cookies.clear();
  }

  async send(method: Method, path: string, body?: unknown): Promise<Response> {
    let req = request(this.app.getHttpServer())
      [method](path)
      .set('Origin', this.origin)
      .set('X-Forwarded-For', this.ip)
      .set('User-Agent', this.userAgent);
    if (this.cookies.size > 0) req = req.set('Cookie', this.cookieHeader);
    const res = body === undefined ? await req : await req.send(body as object);
    this.storeCookies(res);
    return res;
  }

  get(path: string) {
    return this.send('get', path);
  }
  post(path: string, body?: unknown) {
    return this.send('post', path, body ?? {});
  }
  patch(path: string, body: unknown) {
    return this.send('patch', path, body);
  }
  put(path: string, body: unknown) {
    return this.send('put', path, body);
  }
  delete(path: string, body?: unknown) {
    return this.send('delete', path, body);
  }

  attach(path: string, field: string, buffer: Buffer, filename: string): Promise<Response> {
    let req = request(this.app.getHttpServer())
      .post(path)
      .set('Origin', this.origin)
      .set('X-Forwarded-For', this.ip)
      .set('User-Agent', this.userAgent)
      .attach(field, buffer, filename);
    if (this.cookies.size > 0) req = req.set('Cookie', this.cookieHeader);
    return req.then((res) => {
      this.storeCookies(res);
      return res;
    });
  }

  private storeCookies(res: Response): void {
    const header = res.headers['set-cookie'] as unknown as string[] | undefined;
    for (const line of header ?? []) {
      const [pair, ...attrs] = line.split(';');
      const index = pair!.indexOf('=');
      const name = pair!.slice(0, index).trim();
      const value = pair!.slice(index + 1).trim();
      const expired = attrs.some((a) => /^\s*expires=Thu, 01 Jan 1970/i.test(a));
      if (!value || expired) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
  }
}

export function customerBrowser(t: TestApp, ip?: string, userAgent?: string): Browser {
  return new Browser(t.app, CUSTOMER_ORIGIN, ip, userAgent);
}

export function adminBrowser(t: TestApp, ip?: string): Browser {
  return new Browser(
    t.app,
    ADMIN_ORIGIN,
    ip ?? '198.51.100.20',
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
  );
}

export { ADMIN_COOKIE, CUSTOMER_COOKIE };

export const STRONG_PASSWORD = 'river-maple-quiet-41';

let ipCounter = 0;
/** 每次返回不同的测试 IP（10.0.0.0/8 私有地址段），避免限流互相影响。 */
export function nextIp(): string {
  ipCounter++;
  return `10.${(ipCounter >> 16) & 255}.${(ipCounter >> 8) & 255}.${ipCounter & 255}`;
}

export async function registerCustomer(
  t: TestApp,
  overrides: Record<string, unknown> = {},
  browser = customerBrowser(t, nextIp()),
): Promise<{ browser: Browser; loginCode: string; customerId: string; password: string }> {
  const password = (overrides.password as string | undefined) ?? STRONG_PASSWORD;
  const res = await browser.post('/api/c/auth/register', {
    nickname: '小明',
    password,
    passwordConfirm: password,
    ...overrides,
  });
  if (res.status !== 201) {
    throw new Error(`注册失败 ${res.status}: ${JSON.stringify(res.body)}`);
  }
  const loginCode = res.body.loginCode as string;
  const customer = await t.prisma.customer.findUniqueOrThrow({ where: { loginCode } });
  return { browser, loginCode, customerId: customer.id, password };
}

export const ADMIN_PASSWORD = 'operator-lantern-harbor-9';

/** 直接在库中创建已绑定 MFA 的管理员，返回 TOTP 密钥以便生成验证码。 */
export async function seedAdmin(
  t: TestApp,
  username = 'ops',
): Promise<{ id: string; username: string; totpSecret: Buffer }> {
  const hasher = t.app.get(PasswordHasher);
  const totpSecret = generateTotpSecret();
  const now = t.clock.now();
  const admin = await t.prisma.adminUser.create({
    data: {
      username,
      displayName: '服务号',
      passwordHash: await hasher.hash(ADMIN_PASSWORD),
      totpSecretEnc: new Uint8Array(encryptSecret(TEST_TOTP_KEY, totpSecret)),
      mfaEnabledAt: now,
      passwordChangedAt: now,
      createdAt: now,
    },
  });
  return { id: admin.id, username, totpSecret };
}

/** 当前时间步的验证码；`stepOffset` 用来取下一个时间步（同一步的验证码只能用一次）。 */
export function totpCode(t: TestApp, secret: Buffer, stepOffset = 0): string {
  return hotp(secret, totpStep(t.clock.now()) + stepOffset);
}

/** 完整走一遍管理员登录（密码 + TOTP），返回已登录的浏览器。 */
export async function loginAdmin(
  t: TestApp,
  admin: { username: string; totpSecret: Buffer },
  browser = adminBrowser(t),
): Promise<Browser> {
  const login = await browser.post('/api/a/auth/login', {
    username: admin.username,
    password: ADMIN_PASSWORD,
  });
  if (login.status !== 200) throw new Error(`管理员登录失败 ${login.status}`);
  // 每次登录推进一个时间步，避免与上一次用过的验证码冲突
  t.clock.advance(30_000);
  const mfa = await browser.post('/api/a/auth/mfa', { code: totpCode(t, admin.totpSecret) });
  if (mfa.status !== 204) throw new Error(`MFA 失败 ${mfa.status}: ${JSON.stringify(mfa.body)}`);
  return browser;
}

/** 敏感操作前的重新验证。 */
export async function reauth(t: TestApp, browser: Browser, secret: Buffer): Promise<void> {
  t.clock.advance(30_000);
  const res = await browser.post('/api/a/auth/reauth', { code: totpCode(t, secret) });
  if (res.status !== 204) throw new Error(`重新验证失败 ${res.status}`);
}
