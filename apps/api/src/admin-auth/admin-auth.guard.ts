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
import { ADMIN_COOKIE, parseCookies, requestMeta } from '../common/http.js';
import { type AdminAuth, AdminSessionService } from './admin-session.service.js';

const REQUIRE_REAUTH = 'requireReauth';

/** 敏感操作：要求 10 分钟内重新验证过 MFA（PRD S-A07）。 */
export const RequireReauth = () => SetMetadata(REQUIRE_REAUTH, true);

interface AdminRequest extends Request {
  adminAuth?: AdminAuth;
}

function cookieToken(req: Request): string {
  const token = parseCookies(req.headers.cookie).get(ADMIN_COOKIE);
  if (!token) throw new AppException(HttpStatus.UNAUTHORIZED, ErrorCode.AUTH_REQUIRED);
  return token;
}

/** 已通过 MFA 的管理员会话。只认管理员 Cookie 和管理员会话表。 */
@Injectable()
export class AdminAuthGuard implements CanActivate {
  constructor(
    private readonly sessions: AdminSessionService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AdminRequest>();
    const auth = await this.sessions.authenticate(cookieToken(req), 'full', requestMeta(req));
    if (!auth) throw new AppException(HttpStatus.UNAUTHORIZED, ErrorCode.AUTH_SESSION_EXPIRED);

    const needsReauth = this.reflector.getAllAndOverride<boolean>(REQUIRE_REAUTH, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (needsReauth && !this.sessions.hasRecentReauth(auth.session)) {
      throw new AppException(HttpStatus.FORBIDDEN, ErrorCode.ADMIN_REAUTH_REQUIRED);
    }
    req.adminAuth = auth;
    return true;
  }
}

/** 只通过了密码验证、正在进行 MFA 的临时会话。 */
@Injectable()
export class AdminPendingGuard implements CanActivate {
  constructor(private readonly sessions: AdminSessionService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AdminRequest>();
    const auth = await this.sessions.authenticate(cookieToken(req), 'pending', requestMeta(req));
    if (!auth) throw new AppException(HttpStatus.UNAUTHORIZED, ErrorCode.AUTH_SESSION_EXPIRED);
    req.adminAuth = auth;
    return true;
  }
}

export const CurrentAdmin = createParamDecorator((_: unknown, context: ExecutionContext) => {
  const auth = context.switchToHttp().getRequest<AdminRequest>().adminAuth;
  if (!auth) throw new Error('CurrentAdmin 只能用在管理员守卫保护的接口上');
  return auth;
});
