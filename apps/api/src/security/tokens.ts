import { createHash, randomBytes, randomInt } from 'node:crypto';

/** 32 字节加密安全随机令牌，Base64URL 编码（43 个字符），用于会话和恢复链接。 */
export function generateToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

/** 从指定字符集中均匀随机取字符（crypto.randomInt 无取模偏差）。 */
export function randomString(alphabet: string, length: number): string {
  let out = '';
  for (let i = 0; i < length; i++) out += alphabet[randomInt(alphabet.length)];
  return out;
}

/** 临时密码与恢复码使用的字符集：去掉容易混淆的字符。 */
export const READABLE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz';
