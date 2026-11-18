import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  HttpStatus,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ErrorCode } from '@privatechat/shared';
import type { Request } from 'express';
import { AppException } from '../common/app-exception.js';
import { CUSTOMER_COOKIE, parseCookies, requestMeta } from '../common/http.js';
import { type CustomerAuth, CustomerSessionService } from './customer-session.service.js';

const ALLOW_DURING_PASSWORD_CHANGE = 'allowDuringPasswordChange';

/** 标记在"必须修改密码"状态下仍允许访问的接口（PRD 3.6、接口设计 5.1 中带 * 的接口）。 */
export const AllowDuringPasswordChange = () => SetMetadata(ALLOW_DURING_PASSWORD_CHANGE, true);

interface CustomerRequest extends Request {
  customerAuth?: CustomerAuth;
}

/** 只认客户 Cookie 和客户会话表；管理员 Cookie 在这里没有任何作用。 */
@Injectable()
export class CustomerAuthGuard implements CanActivate {
  constructor(
    private readonly sessions: CustomerSessionService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<CustomerRequest>();
    const token = parseCookies(req.headers.cookie).get(CUSTOMER_COOKIE);
    if (!token) throw new AppException(HttpStatus.UNAUTHORIZED, ErrorCode.AUTH_REQUIRED);

    const auth = await this.sessions.authenticate(token, requestMeta(req));
    if (!auth) throw new AppException(HttpStatus.UNAUTHORIZED, ErrorCode.AUTH_SESSION_EXPIRED);

    const allowed = this.reflector.getAllAndOverride<boolean>(ALLOW_DURING_PASSWORD_CHANGE, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (auth.customer.mustChangePassword && !allowed) {
      throw new AppException(HttpStatus.FORBIDDEN, ErrorCode.AUTH_PASSWORD_CHANGE_REQUIRED);
    }

    req.customerAuth = auth;
    return true;
  }
}

/** 取当前登录的客户和会话；只能用在 CustomerAuthGuard 保护的接口上。 */
export const CurrentCustomer = createParamDecorator((_: unknown, context: ExecutionContext) => {
  const auth = context.switchToHttp().getRequest<CustomerRequest>().customerAuth;
  if (!auth) throw new Error('CurrentCustomer 只能用在 CustomerAuthGuard 保护的接口上');
  return auth;
});
