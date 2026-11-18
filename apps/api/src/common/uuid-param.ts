import { HttpStatus, ParseUUIDPipe } from '@nestjs/common';
import { ErrorCode } from '@privatechat/shared';
import { AppException } from './app-exception.js';

/** 路径中的 ID 格式不对时与"不存在"一样返回 404，不暴露格式信息。 */
export function uuidParam(): ParseUUIDPipe {
  return new ParseUUIDPipe({
    exceptionFactory: () => new AppException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND),
  });
}
