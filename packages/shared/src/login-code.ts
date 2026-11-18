/** 去掉 0/O、1/I/L 等容易看错的字符后剩下的 31 个字符。 */
export const LOGIN_CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const LOGIN_CODE_PREFIX = 'PC-';
export const LOGIN_CODE_BODY_LENGTH = 8;
export const LOGIN_CODE_PATTERN = /^PC-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8}$/;

/**
 * 规范化用户输入的登录编号：去掉所有空白、转大写、缺少前缀时补上 `PC-`。
 * 不保证结果合法，调用方需再用 {@link isValidLoginCode} 判断。
 */
export function normalizeLoginCode(input: string): string {
  const compact = input.replace(/\s+/g, '').toUpperCase();
  return compact.startsWith(LOGIN_CODE_PREFIX) ? compact : `${LOGIN_CODE_PREFIX}${compact}`;
}

export function isValidLoginCode(code: string): boolean {
  return LOGIN_CODE_PATTERN.test(code);
}

/** 登录编号去掉 `PC-` 前缀后的 8 位字符，用于检查密码中是否包含编号。 */
export function loginCodeBody(code: string): string {
  return code.startsWith(LOGIN_CODE_PREFIX) ? code.slice(LOGIN_CODE_PREFIX.length) : code;
}
