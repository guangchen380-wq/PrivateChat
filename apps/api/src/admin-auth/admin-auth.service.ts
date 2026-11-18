import { HttpStatus, Injectable } from '@nestjs/common';
import {
  ADMIN_PASSWORD_MIN_LENGTH,
  type AdminLoginResponse,
  type AdminMfaSetupInfo,
  type AdminMfaSetupResponse,
  adminChangePasswordRequestSchema,
  adminLoginRequestSchema,
  ErrorCode,
} from '@privatechat/shared';
import type { z } from 'zod';
import { AuditService } from '../audit/audit.service.js';
import { AppException } from '../common/app-exception.js';
import { Clock } from '../common/clock.js';
import type { RequestMeta } from '../common/http.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { LoginThrottle } from '../security/login-throttle.service.js';
import { PasswordHasher } from '../security/password-hasher.service.js';
import { PasswordPolicy } from '../security/password-policy.service.js';
import { base32Encode } from '../security/totp.js';
import { AdminMfaService } from './admin-mfa.service.js';
import {
  type AdminAuth,
  AdminSessionService,
  type IssuedAdminSession,
} from './admin-session.service.js';

type LoginInput = z.output<typeof adminLoginRequestSchema>;
type ChangePasswordInput = z.output<typeof adminChangePasswordRequestSchema>;

function invalidCredentials(): AppException {
  return new AppException(HttpStatus.UNAUTHORIZED, ErrorCode.AUTH_INVALID_CREDENTIALS, {
    message: '用户名或密码错误',
  });
}

function invalidMfaCode(): AppException {
  return new AppException(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED, {
    fields: { code: '验证码不正确或已使用' },
  });
}

/**
 * 管理员登录分两步：密码正确后得到 5 分钟有效的临时会话，再通过 MFA（或首次绑定 MFA）
 * 换发正式会话。临时会话不能访问任何业务接口。
 */
@Injectable()
export class AdminAuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly sessions: AdminSessionService,
    private readonly mfa: AdminMfaService,
    private readonly hasher: PasswordHasher,
    private readonly policy: PasswordPolicy,
    private readonly throttle: LoginThrottle,
    private readonly audit: AuditService,
  ) {}

  async login(
    input: LoginInput,
    meta: RequestMeta,
  ): Promise<{ response: AdminLoginResponse; session: IssuedAdminSession }> {
    const username = input.username.toLowerCase();
    await this.throttle.assertAllowed('admin', username, meta.ip);

    const admin = await this.prisma.adminUser.findUnique({ where: { username } });
    if (!admin) {
      await this.hasher.dummyVerify(input.password);
      await this.throttle.record('admin', username, meta.ip, false, 'invalid_credentials');
      throw invalidCredentials();
    }
    if (!(await this.hasher.verify(admin.passwordHash, input.password))) {
      await this.throttle.record('admin', username, meta.ip, false, 'invalid_credentials');
      throw invalidCredentials();
    }
    if (this.hasher.needsRehash(admin.passwordHash)) {
      await this.prisma.adminUser.update({
        where: { id: admin.id },
        data: { passwordHash: await this.hasher.hash(input.password) },
      });
    }
    // 密码这一步不记录成功：只有 MFA 通过才算登录成功，避免知道密码的人反复登录来清零失败计数
    const session = await this.sessions.createPending(admin.id, meta);
    return { response: { next: admin.mfaEnabledAt ? 'mfa' : 'mfa_setup' }, session };
  }

  async verifyMfa(auth: AdminAuth, code: string, meta: RequestMeta): Promise<IssuedAdminSession> {
    const { admin, session } = auth;
    if (!admin.mfaEnabledAt) {
      throw new AppException(HttpStatus.CONFLICT, ErrorCode.CONFLICT, {
        message: '尚未绑定两步验证',
      });
    }
    await this.throttle.assertAllowed('admin', admin.username, meta.ip);
    const issued = await this.prisma.$transaction(async (tx) => {
      if (!(await this.mfa.verifyAnyCode(tx, admin, code, meta.ip))) return null;
      const issued = await this.sessions.promote(tx, session.id);
      await this.audit.log(
        { actorType: 'admin', actorId: admin.id, action: 'admin.login', ip: meta.ip },
        tx,
      );
      return issued;
    });
    if (!issued) {
      await this.throttle.record('admin', admin.username, meta.ip, false, 'mfa_invalid');
      throw invalidMfaCode();
    }
    await this.throttle.record('admin', admin.username, meta.ip, true);
    return issued;
  }

  async beginMfaSetup(auth: AdminAuth): Promise<AdminMfaSetupInfo> {
    this.assertMfaNotEnabled(auth);
    const { otpauthUrl, secret } = await this.mfa.beginSetup(auth.admin);
    return { otpauthUrl, secret: base32Encode(secret) };
  }

  /** 用验证器 App 显示的第一个验证码确认绑定，返回只显示一次的恢复码。 */
  async completeMfaSetup(
    auth: AdminAuth,
    code: string,
    meta: RequestMeta,
  ): Promise<{ response: AdminMfaSetupResponse; session: IssuedAdminSession }> {
    this.assertMfaNotEnabled(auth);
    await this.throttle.assertAllowed('admin', auth.admin.username, meta.ip);
    const result = await this.prisma.$transaction(async (tx) => {
      if (!/^\d{6}$/.test(code) || !(await this.mfa.verifyTotp(tx, auth.admin, code))) return null;
      const recoveryCodes = await this.mfa.enable(tx, auth.admin);
      const session = await this.sessions.promote(tx, auth.session.id);
      await this.audit.log(
        { actorType: 'admin', actorId: auth.admin.id, action: 'admin.mfa_enabled', ip: meta.ip },
        tx,
      );
      return { response: { recoveryCodes }, session };
    });
    if (!result) {
      await this.throttle.record('admin', auth.admin.username, meta.ip, false, 'mfa_invalid');
      throw invalidMfaCode();
    }
    await this.throttle.record('admin', auth.admin.username, meta.ip, true);
    return result;
  }

  /** 敏感操作前重新验证 MFA，10 分钟内有效。 */
  async reauth(auth: AdminAuth, code: string, meta: RequestMeta): Promise<void> {
    await this.throttle.assertAllowed('admin', auth.admin.username, meta.ip);
    const ok = await this.prisma.$transaction((tx) =>
      this.mfa.verifyAnyCode(tx, auth.admin, code, meta.ip),
    );
    if (!ok) {
      await this.throttle.record('admin', auth.admin.username, meta.ip, false, 'mfa_invalid');
      throw invalidMfaCode();
    }
    await this.throttle.record('admin', auth.admin.username, meta.ip, true);
    await this.sessions.markReauth(auth.session.id);
  }

  async logout(auth: AdminAuth): Promise<void> {
    await this.sessions.revokeOne(this.prisma, auth.admin.id, auth.session.id, 'logout');
  }

  async changePassword(
    auth: AdminAuth,
    input: ChangePasswordInput,
    meta: RequestMeta,
  ): Promise<void> {
    const { admin, session } = auth;
    await this.throttle.assertAllowed('admin', admin.username, meta.ip);
    if (!(await this.hasher.verify(admin.passwordHash, input.currentPassword))) {
      await this.throttle.record('admin', admin.username, meta.ip, false, 'wrong_password');
      throw new AppException(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED, {
        fields: { currentPassword: '当前密码不正确' },
      });
    }
    const problem = this.policy.check(input.newPassword, {
      minLength: ADMIN_PASSWORD_MIN_LENGTH,
      identifiers: [admin.username, admin.displayName],
    });
    if (problem) {
      throw new AppException(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED, {
        fields: { newPassword: problem },
      });
    }
    const passwordHash = await this.hasher.hash(input.newPassword);
    await this.prisma.$transaction(async (tx) => {
      await tx.adminUser.update({
        where: { id: admin.id },
        data: { passwordHash, passwordChangedAt: this.clock.now() },
      });
      const revoked = input.revokeOtherSessions
        ? await this.sessions.revokeAll(tx, admin.id, 'password_changed', session.id)
        : 0;
      await this.audit.log(
        {
          actorType: 'admin',
          actorId: admin.id,
          action: 'admin.password_changed',
          ip: meta.ip,
          metadata: { revokedSessions: revoked },
        },
        tx,
      );
    });
  }

  async revokeOwnSession(auth: AdminAuth, sessionId: string, meta: RequestMeta): Promise<void> {
    const revoked = await this.sessions.revokeOne(
      this.prisma,
      auth.admin.id,
      sessionId,
      'self_revoked',
    );
    if (!revoked) throw new AppException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND);
    await this.audit.log({
      actorType: 'admin',
      actorId: auth.admin.id,
      action: 'admin.session_revoked',
      ip: meta.ip,
      metadata: { sessionId },
    });
  }

  private assertMfaNotEnabled(auth: AdminAuth): void {
    if (auth.admin.mfaEnabledAt) {
      throw new AppException(HttpStatus.CONFLICT, ErrorCode.CONFLICT, {
        message: '两步验证已绑定。如需重新绑定，请在服务器上使用管理命令重置',
      });
    }
  }
}
