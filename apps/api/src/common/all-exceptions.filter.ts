import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { type ApiErrorBody, ErrorCode, errorCodeForStatus } from '@privatechat/shared';
import type { Response } from 'express';

const DEFAULT_MESSAGES: Partial<Record<ErrorCode, string>> = {
  [ErrorCode.VALIDATION_FAILED]: '请求参数有误',
  [ErrorCode.AUTH_REQUIRED]: '请先登录',
  [ErrorCode.FORBIDDEN]: '没有权限执行此操作',
  [ErrorCode.NOT_FOUND]: '资源不存在',
  [ErrorCode.CONFLICT]: '操作冲突，请刷新后重试',
  [ErrorCode.RATE_LIMITED]: '操作过于频繁，请稍后再试',
  [ErrorCode.SERVICE_UNAVAILABLE]: '服务暂时不可用，请稍后再试',
  [ErrorCode.INTERNAL_ERROR]: '服务器内部错误，请稍后再试',
};

/**
 * 把所有异常转换为统一的错误响应格式 { error: { code, message } }。
 * 未预期的异常只向客户端返回通用提示，详细信息仅写入服务端日志。
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();

    const status =
      exception instanceof HttpException ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;
    const code = errorCodeForStatus(status);

    if (status >= 500) {
      this.logger.error(exception instanceof Error ? exception.stack : String(exception));
    }

    const body: ApiErrorBody = {
      error: { code, message: DEFAULT_MESSAGES[code] ?? '请求失败' },
    };
    res.status(status).json(body);
  }
}
