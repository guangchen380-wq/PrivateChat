import { HttpStatus, type PipeTransform } from '@nestjs/common';
import { ErrorCode } from '@privatechat/shared';
import type { z } from 'zod';
import { AppException } from './app-exception.js';

/** 用共享的 zod 定义校验请求体或查询参数，失败时返回字段级错误。 */
export class ZodPipe<S extends z.ZodType> implements PipeTransform<unknown, z.output<S>> {
  constructor(private readonly schema: S) {}

  transform(value: unknown): z.output<S> {
    const result = this.schema.safeParse(value ?? {});
    if (result.success) return result.data;
    const fields: Record<string, string> = {};
    for (const issue of result.error.issues) {
      const key = issue.path.length > 0 ? issue.path.join('.') : '_';
      fields[key] ??= issue.message;
    }
    throw new AppException(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED, { fields });
  }
}
