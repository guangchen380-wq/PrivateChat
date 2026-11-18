import { z } from 'zod';

export const NICKNAME_MAX_LENGTH = 32;
export const REAL_NAME_MAX_LENGTH = 50;

/** 控制字符和会改变文字显示方向的字符，可被用来伪装文本。 */
const FORBIDDEN_TEXT_CHARS = /[\p{Cc}\u202A-\u202E\u2066-\u2069]/u;

function charLength(value: string): number {
  return [...value].length;
}

export const nicknameSchema = z
  .string()
  .trim()
  .min(1, '请填写昵称')
  .refine((v) => charLength(v) <= NICKNAME_MAX_LENGTH, `昵称不能超过 ${NICKNAME_MAX_LENGTH} 个字`)
  .refine((v) => !FORBIDDEN_TEXT_CHARS.test(v), '昵称包含不支持的字符');

/** 选填的真实姓名：空字符串视为未填写（null）。 */
export const realNameSchema = z
  .string()
  .trim()
  .refine((v) => charLength(v) <= REAL_NAME_MAX_LENGTH, `姓名不能超过 ${REAL_NAME_MAX_LENGTH} 个字`)
  .refine((v) => !FORBIDDEN_TEXT_CHARS.test(v), '姓名包含不支持的字符')
  .transform((v) => (v === '' ? null : v));

/**
 * 手机号规范化：去掉空格、横线、括号和点；保留开头的 `+`；其余必须是数字，共 5–20 位。
 * 不合法时返回 null。
 */
export function normalizePhone(input: string): string | null {
  const compact = input.trim().replace(/[\s\-().]/g, '');
  const hasPlus = compact.startsWith('+');
  const digits = hasPlus ? compact.slice(1) : compact;
  if (!/^\d{5,20}$/.test(digits)) return null;
  return hasPlus ? `+${digits}` : digits;
}

/** 选填的手机号：空字符串视为未填写（null），支持 +1、+81、+86 等国际格式。 */
export const phoneSchema = z
  .string()
  .trim()
  .transform((v, ctx) => {
    if (v === '') return null;
    const normalized = normalizePhone(v);
    if (normalized === null) {
      ctx.addIssue({ code: 'custom', message: '手机号格式不正确' });
      return z.NEVER;
    }
    return normalized;
  });

/** 浏览器上报的 IANA 时区名，例如 `America/Toronto`。格式不对时忽略，不阻止登录。 */
export const timezoneSchema = z
  .string()
  .max(64)
  .regex(/^[A-Za-z0-9_+\-/]+$/)
  .optional()
  .catch(undefined);
