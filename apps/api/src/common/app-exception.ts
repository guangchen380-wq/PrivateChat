import { HttpException } from '@nestjs/common';
import type { ErrorCode } from '@privatechat/shared';

export interface AppExceptionOptions {
  message?: string;
  fields?: Record<string, string>;
  retryAfterSeconds?: number;
}

/** 带业务错误码的异常，由全局过滤器转换为统一错误格式。 */
export class AppException extends HttpException {
  constructor(
    status: number,
    readonly code: ErrorCode,
    readonly details: AppExceptionOptions = {},
  ) {
    super(code, status);
  }
}
