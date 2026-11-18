import { Injectable } from '@nestjs/common';

/** 所有依赖当前时间的业务逻辑都通过它取时间，测试中替换为可控的时钟。 */
@Injectable()
export class Clock {
  now(): Date {
    return new Date();
  }
}

export const MINUTE_MS = 60_000;
export const HOUR_MS = 60 * MINUTE_MS;
export const DAY_MS = 24 * HOUR_MS;
