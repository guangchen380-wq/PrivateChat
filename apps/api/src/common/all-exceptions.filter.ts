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
import { MulterError } from 'multer';
import { AppException } from './app-exception.js';

const DEFAULT_MESSAGES: Record<ErrorCode, string> = {
  [ErrorCode.VALIDATION_FAILED]: '请求参数有误',
  [ErrorCode.AUTH_REQUIRED]: '请先登录',
  [ErrorCode.AUTH_INVALID_CREDENTIALS]: '登录编号或密码错误',
  [ErrorCode.AUTH_SESSION_EXPIRED]: '登录已过期，请重新登录',
  [ErrorCode.AUTH_PASSWORD_CHANGE_REQUIRED]: '请先设置新密码',
  [ErrorCode.AUTH_LOCKED]: '尝试次数过多，请稍后再试',
  [ErrorCode.ACCOUNT_DISABLED]: '账号已停用，请联系运营者',
  [ErrorCode.ACCOUNT_DELETED]: '该账号已注销，只能查看',
  [ErrorCode.ADMIN_REAUTH_REQUIRED]: '请先重新输入验证码',
  [ErrorCode.REGISTRATION_CLOSED]: '暂不开放注册，请联系运营者',
  [ErrorCode.RECOVERY_LINK_INVALID]: '恢复链接无效或已过期，请联系运营者重新获取',
  [ErrorCode.ORIGIN_REJECTED]: '请求来源不被允许',
  [ErrorCode.UNSUPPORTED_MEDIA_TYPE]: '请求格式不支持',
  [ErrorCode.UPLOAD_TOO_LARGE]: '文件过大',
  [ErrorCode.UPLOAD_UNSUPPORTED_TYPE]: '不支持的图片格式',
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

    let status =
      exception instanceof HttpException ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;
    let code = exception instanceof AppException ? exception.code : errorCodeForStatus(status);
    let options = exception instanceof AppException ? exception.details : {};
    if (exception instanceof MulterError && exception.code === 'LIMIT_FILE_SIZE') {
      status = HttpStatus.PAYLOAD_TOO_LARGE;
      code = ErrorCode.UPLOAD_TOO_LARGE;
      options = {};
    }

    if (status >= 500) {
      this.logger.error(exception instanceof Error ? exception.stack : String(exception));
    }

    const body: ApiErrorBody = {
      error: {
        code,
        message: options.message ?? DEFAULT_MESSAGES[code],
        ...(options.fields ? { fields: options.fields } : {}),
        ...(options.retryAfterSeconds !== undefined
          ? { retryAfterSeconds: options.retryAfterSeconds }
          : {}),
      },
    };
    if (options.retryAfterSeconds !== undefined) {
      res.setHeader('Retry-After', String(options.retryAfterSeconds));
    }
    res.status(status).json(body);
  }
}
