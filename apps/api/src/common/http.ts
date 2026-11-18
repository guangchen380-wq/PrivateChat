import type { CookieOptions, Request } from 'express';

export interface RequestMeta {
  ip: string;
  userAgent: string | null;
}

/** 客户端真实 IP 由 Express 按 trust proxy 设置解析；IPv4 映射地址还原为 IPv4。 */
export function requestMeta(req: Request): RequestMeta {
  const raw = req.ip ?? req.socket.remoteAddress ?? '0.0.0.0';
  const ip = raw.startsWith('::ffff:') ? raw.slice('::ffff:'.length) : raw;
  const ua = req.headers['user-agent'];
  return { ip, userAgent: typeof ua === 'string' ? ua.slice(0, 300) : null };
}

/** 解析 Cookie 请求头；同名 Cookie 只取第一个（与浏览器发送顺序中最具体的一个对应）。 */
export function parseCookies(header: string | undefined): Map<string, string> {
  const cookies = new Map<string, string>();
  if (!header) return cookies;
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index <= 0) continue;
    const name = part.slice(0, index).trim();
    if (cookies.has(name)) continue;
    let value = part.slice(index + 1).trim();
    if (value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
    try {
      cookies.set(name, decodeURIComponent(value));
    } catch {
      cookies.set(name, value);
    }
  }
  return cookies;
}

export const CUSTOMER_COOKIE = '__Host-pc_c';
export const ADMIN_COOKIE = '__Host-pc_a';

/** `__Host-` 前缀要求 Secure、Path=/ 且不带 Domain，浏览器借此保证 Cookie 只属于当前主机。 */
export function sessionCookieOptions(expires: Date): CookieOptions {
  return { httpOnly: true, secure: true, sameSite: 'lax', path: '/', expires };
}

export function clearedCookieOptions(): CookieOptions {
  return { httpOnly: true, secure: true, sameSite: 'lax', path: '/' };
}
