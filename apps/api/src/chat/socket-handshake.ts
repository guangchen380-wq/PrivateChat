import type { IncomingMessage } from 'node:http';
import { parseCookies, requestMeta } from '../common/http.js';
import type { AppConfig } from '../config/env.schema.js';

export function expectedOrigin(config: AppConfig, realm: 'customer' | 'admin'): string {
  return realm === 'customer' ? config.customerOrigin : config.adminOrigin;
}

/** 去掉 Origin 末尾斜杠，避免与配置不一致导致 Socket 握手失败。 */
export function normalizeOriginHeader(value: string | undefined): string | undefined {
  if (typeof value !== 'string' || value.length === 0) return undefined;
  return value.endsWith('/') ? value.slice(0, -1) : value;
}

export function handshakeOriginOk(
  config: AppConfig,
  realm: 'customer' | 'admin',
  req: IncomingMessage,
): boolean {
  const expected = normalizeOriginHeader(expectedOrigin(config, realm));
  const origin = normalizeOriginHeader(req.headers.origin);
  return origin === expected;
}

export function cookieToken(realm: 'customer' | 'admin', req: IncomingMessage): string | undefined {
  const name = realm === 'customer' ? '__Host-pc_c' : '__Host-pc_a';
  return parseCookies(req.headers.cookie).get(name);
}

export function handshakeMeta(req: IncomingMessage): { ip: string; userAgent: string | null } {
  const raw = req.socket.remoteAddress ?? '0.0.0.0';
  const ip = raw.startsWith('::ffff:') ? raw.slice('::ffff:'.length) : raw;
  const ua = req.headers['user-agent'];
  return { ip, userAgent: typeof ua === 'string' ? ua.slice(0, 300) : null };
}

/** supertest / e2e 通过 extraHeaders 传入 Origin 时，与 Express requestMeta 行为一致。 */
export function requestMetaFromIncoming(req: IncomingMessage) {
  const forwarded = req.headers['x-forwarded-for'];
  const ip =
    typeof forwarded === 'string' && forwarded.length > 0
      ? forwarded.split(',')[0]!.trim()
      : handshakeMeta(req).ip;
  return requestMeta({ ip, headers: req.headers, socket: req.socket } as never);
}
