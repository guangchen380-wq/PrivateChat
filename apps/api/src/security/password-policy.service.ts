import { readFileSync } from 'node:fs';
import { Injectable } from '@nestjs/common';
import { checkPasswordRules, PASSWORD_RULE_MESSAGES } from '@privatechat/shared';

const COMMON_PASSWORDS_FILE = new URL('../../data/common-passwords.txt', import.meta.url);

export interface PasswordPolicyOptions {
  minLength: number;
  /** 不允许出现在密码中的文本，例如登录编号的 8 位字符或管理员用户名。 */
  identifiers?: readonly string[];
}

/** 服务端完整的密码规则：共享规则 + 常见弱密码清单（规则 P-04）。 */
@Injectable()
export class PasswordPolicy {
  private readonly common: ReadonlySet<string>;

  constructor() {
    const lines = readFileSync(COMMON_PASSWORDS_FILE, 'utf8').split('\n');
    this.common = new Set(lines.map((l) => l.trim()).filter(Boolean));
  }

  get commonPasswordCount(): number {
    return this.common.size;
  }

  /** 返回违反规则时的提示文案；符合规则返回 null。 */
  check(password: string, options: PasswordPolicyOptions): string | null {
    const violation = checkPasswordRules(password, options);
    if (violation === 'too_short') return `密码至少需要 ${options.minLength} 位`;
    if (violation) return PASSWORD_RULE_MESSAGES[violation];
    if (this.common.has(password.toLowerCase())) return PASSWORD_RULE_MESSAGES.too_common;
    return null;
  }
}
