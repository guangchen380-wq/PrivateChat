import { Injectable } from '@nestjs/common';
import {
  LOGIN_CODE_ALPHABET,
  LOGIN_CODE_BODY_LENGTH,
  LOGIN_CODE_PREFIX,
} from '@privatechat/shared';
import { randomString } from './tokens.js';

/** 生成登录编号。独立成可注入的类，便于测试中模拟编号冲突（ACC-06）。 */
@Injectable()
export class LoginCodeGenerator {
  generate(): string {
    return LOGIN_CODE_PREFIX + randomString(LOGIN_CODE_ALPHABET, LOGIN_CODE_BODY_LENGTH);
  }
}
