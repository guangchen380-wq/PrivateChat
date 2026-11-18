import { HttpStatus, Injectable } from '@nestjs/common';
import {
  CUSTOMER_PASSWORD_MIN_LENGTH,
  type CustomerProfile,
  customerChangePasswordRequestSchema,
  ErrorCode,
  loginCodeBody,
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
import { toCustomerProfile } from './customer-profile.js';
import { type CustomerAuth, CustomerSessionService } from './customer-session.service.js';

type ChangePasswordInput = z.output<typeof customerChangePasswordRequestSchema>;

@Injectable()
export class CustomerAccountService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly sessions: CustomerSessionService,
    private readonly hasher: PasswordHasher,
    private readonly policy: PasswordPolicy,
    private readonly throttle: LoginThrottle,
    private readonly audit: AuditService,
  ) {}

  /** 客户只能修改昵称；登录编号、姓名、手机号都不能由客户修改。 */
  async updateNickname(customerId: string, nickname: string): Promise<CustomerProfile> {
    const updated = await this.prisma.customer.update({
      where: { id: customerId },
      data: { nickname },
    });
    return toCustomerProfile(updated);
  }

  /**
   * 修改密码。处于"必须修改密码"状态（临时密码登录）时不需要当前密码，并且总是撤销其他设备。
   * 当前密码错误计入登录失败次数，防止借已登录的会话暴力猜测密码。
   */
  async changePassword(
    auth: CustomerAuth,
    input: ChangePasswordInput,
    meta: RequestMeta,
  ): Promise<CustomerProfile> {
    const { customer, session } = auth;
    if (!customer.mustChangePassword) {
      await this.throttle.assertAllowed('customer', customer.loginCode, meta.ip);
      const ok =
        input.currentPassword !== undefined &&
        (await this.hasher.verify(customer.passwordHash, input.currentPassword));
      if (!ok) {
        await this.throttle.record(
          'customer',
          customer.loginCode,
          meta.ip,
          false,
          'wrong_password',
        );
        throw new AppException(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED, {
          fields: { currentPassword: '当前密码不正确' },
        });
      }
    }

    const problem = this.policy.check(input.newPassword, {
      minLength: CUSTOMER_PASSWORD_MIN_LENGTH,
      identifiers: [loginCodeBody(customer.loginCode)],
    });
    if (problem) {
      throw new AppException(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED, {
        fields: { newPassword: problem },
      });
    }
    const passwordHash = await this.hasher.hash(input.newPassword);
    const revokeOthers = input.revokeOtherSessions || customer.mustChangePassword;

    const updated = await this.prisma.$transaction(async (tx) => {
      const now = this.clock.now();
      const updated = await tx.customer.update({
        where: { id: customer.id },
        data: { passwordHash, mustChangePassword: false, passwordChangedAt: now },
      });
      const revoked = revokeOthers
        ? await this.sessions.revokeAll(tx, customer.id, 'password_changed', session.id)
        : 0;
      await this.audit.log(
        {
          actorType: 'customer',
          actorId: customer.id,
          action: 'customer.password_changed',
          targetType: 'customer',
          targetId: customer.id,
          ip: meta.ip,
          metadata: { revokedSessions: revoked },
        },
        tx,
      );
      return updated;
    });
    return toCustomerProfile(updated);
  }

  /** 撤销自己的某台设备。会话不属于自己时返回 404，不暴露它是否存在（ISO-05）。 */
  async revokeOwnSession(auth: CustomerAuth, sessionId: string): Promise<void> {
    const revoked = await this.sessions.revokeOne(
      this.prisma,
      auth.customer.id,
      sessionId,
      'self_revoked',
    );
    if (!revoked) throw new AppException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND);
  }
}
