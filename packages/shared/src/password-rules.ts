export const CUSTOMER_PASSWORD_MIN_LENGTH = 10;
export const ADMIN_PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;
export const PASSWORD_MIN_DISTINCT_CHARS = 4;

export type PasswordRuleViolation =
  'too_short' | 'too_long' | 'too_repetitive' | 'contains_identifier';

export const PASSWORD_RULE_MESSAGES: Record<PasswordRuleViolation | 'too_common', string> = {
  too_short: '密码太短',
  too_long: `密码不能超过 ${PASSWORD_MAX_LENGTH} 位`,
  too_repetitive: '密码重复字符太多，请换一个更复杂的密码',
  contains_identifier: '密码不能包含登录编号或用户名',
  too_common: '这个密码太常见，容易被猜到，请换一个',
};

/** 按字符（而非 UTF-16 码元）计算长度，表情等字符算 1 位。 */
export function passwordLength(password: string): number {
  return [...password].length;
}

/**
 * 前后端共用的密码规则检查（不含常见弱密码清单，清单只在服务端检查）。
 * `identifiers` 为不允许出现在密码中的文本，例如登录编号去掉前缀后的 8 位字符。
 */
export function checkPasswordRules(
  password: string,
  options: { minLength: number; identifiers?: readonly string[] },
): PasswordRuleViolation | null {
  const length = passwordLength(password);
  if (length < options.minLength) return 'too_short';
  if (length > PASSWORD_MAX_LENGTH) return 'too_long';
  if (new Set(password).size < PASSWORD_MIN_DISTINCT_CHARS) return 'too_repetitive';
  const lowered = password.toLowerCase();
  for (const identifier of options.identifiers ?? []) {
    if (identifier.length >= 4 && lowered.includes(identifier.toLowerCase())) {
      return 'contains_identifier';
    }
  }
  return null;
}
