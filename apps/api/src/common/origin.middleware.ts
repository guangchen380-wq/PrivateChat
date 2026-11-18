import { HttpStatus, Inject, Injectable, type NestMiddleware } from '@nestjs/common';
import { ErrorCode } from '@privatechat/shared';
import type { NextFunction, Request, Response } from 'express';
import { APP_CONFIG } from '../config/config.module.js';
import type { AppConfig } from '../config/env.schema.js';
import { AppException } from './app-exception.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * 防 CSRF：修改类请求的 Origin 必须是对应前端的地址；请求体只接受 JSON。
 * 客户接口只接受客户端地址，管理接口只接受后台地址，两者不能互通。
 */
@Injectable()
export class OriginGuardMiddleware implements NestMiddleware {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  use(req: Request, _res: Response, next: NextFunction): void {
    if (SAFE_METHODS.has(req.method)) return next();

    const path = req.originalUrl.split('?', 1)[0]!;
    const expected = path.startsWith('/api/c/')
      ? this.config.customerOrigin
      : path.startsWith('/api/a/')
        ? this.config.adminOrigin
        : null;
    if (expected === null) return next();

    if (req.headers.origin !== expected) {
      throw new AppException(HttpStatus.FORBIDDEN, ErrorCode.ORIGIN_REJECTED);
    }

    const hasBody =
      Number(req.headers['content-length'] ?? 0) > 0 || 'transfer-encoding' in req.headers;
    const contentType = req.headers['content-type'] ?? '';
    if (hasBody && !/^application\/json(;|$)/i.test(contentType)) {
      const multipartUpload =
        /^multipart\/form-data(;|$)/i.test(contentType) &&
        (path === '/api/c/attachments' ||
          (/^\/api\/a\/conversations\/[^/]+\/attachments$/.test(path) && req.method === 'POST'));
      if (!multipartUpload) {
        throw new AppException(HttpStatus.UNSUPPORTED_MEDIA_TYPE, ErrorCode.UNSUPPORTED_MEDIA_TYPE);
      }
    }
    next();
  }
}
