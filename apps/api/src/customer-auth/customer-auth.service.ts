import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import {
  CUSTOMER_PASSWORD_MIN_LENGTH,
  type CustomerLoginResponse,
  type CustomerRegisterResponse,
  customerLoginRequestSchema,
  customerRegisterRequestSchema,
  ErrorCode,
  isValidLoginCode,
  loginCodeBody,
  normalizeLoginCode,
  recoveryCompleteRequestSchema,
} from '@privatechat/shared';
import type { z } from 'zod';
import { AuditService } from '../audit/audit.service.js';
import { AppException } from '../common/app-exception.js';
import { Clock, HOUR_MS } from '../common/clock.js';
import type { RequestMeta } from '../common/http.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { LoginCodeGenerator } from '../security/login-code.generator.js';
import { LoginThrottle } from '../security/login-throttle.service.js';
import { PasswordHasher } from '../security/password-hasher.service.js';
import { PasswordPolicy } from '../security/password-policy.service.js';
import { sha256Hex } from '../security/tokens.js';
import { SettingsService } from '../settings/settings.service.js';
import { toCustomerProfile, validTimezone } from './customer-profile.js';
import { type IssuedSession, CustomerSessionService } from './customer-session.service.js';

export const REGISTRATIONS_PER_IP_PER_HOUR = 10;
export const LOGIN_CODE_MAX_ATTEMPTS = 5;

type RegisterInput = z.output<typeof customerRegisterRequestSchema>;
type LoginInput = z.output<typeof customerLoginRequestSchema>;
type RecoveryCompleteInput = z.output<typeof recoveryCompleteRequestSchema>;

class RegistrationRateLimited extends Error {}

function invalidCredentials(): AppException {
  return new AppException(HttpStatus.UNAUTHORIZED, ErrorCode.AUTH_INVALID_CREDENTIALS);
}

function isLoginCodeConflict(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002' &&
    JSON.stringify(error.meta ?? {}).includes('login_code')
  );
}

@Injectable()
export class CustomerAuthService {
  private readonly logger = new Logger(CustomerAuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly sessions: CustomerSessionService,
    private readonly hasher: PasswordHasher,
    private readonly policy: PasswordPolicy,
    private readonly codes: LoginCodeGenerator,
    private readonly throttle: LoginThrottle,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
  ) {}

  async registrationOpen(): Promise<boolean> {
    return this.settings.isRegistrationOpen();
  }

  /**
   * 注册（接口设计第 2 节）。登录编号由数据库唯一约束裁决：直接插入，冲突时换一个编号重试，
   * 不做"先查再插"，因此并发注册也不会重复。
   */
  async register(
    input: RegisterInput,
    meta: RequestMeta,
  ): Promise<{ response: CustomerRegisterResponse; session: IssuedSession }> {
    if (input.website) {
      throw new AppException(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED);
    }
    if (!(await this.settings.isRegistrationOpen())) {
      throw new AppException(HttpStatus.FORBIDDEN, ErrorCode.REGISTRATION_CLOSED);
    }
    if ((await this.recentRegistrations(this.prisma, meta.ip)) >= REGISTRATIONS_PER_IP_PER_HOUR) {
      throw this.registrationRateLimited();
    }
    const problem = this.policy.check(input.password, { minLength: CUSTOMER_PASSWORD_MIN_LENGTH });
    if (problem) {
      throw new AppException(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED, {
        fields: { password: problem },
      });
    }

    const passwordHash = await this.hasher.hash(input.password);
    const timezone = validTimezone(input.timezone);

    for (let attempt = 1; attempt <= LOGIN_CODE_MAX_ATTEMPTS; attempt++) {
      const loginCode = this.codes.generate();
      // 密码碰巧包含新编号时换一个编号，而不是要求用户改密码
      if (input.password.toUpperCase().includes(loginCodeBody(loginCode))) continue;
      try {
        return await this.createAccount(input, loginCode, passwordHash, timezone, meta);
      } catch (error) {
        if (error instanceof RegistrationRateLimited) throw this.registrationRateLimited();
        if (isLoginCodeConflict(error)) {
          this.logger.warn(`登录编号冲突，重新生成（第 ${attempt} 次）`);
          continue;
        }
        throw error;
      }
    }
    throw new Error(`连续 ${LOGIN_CODE_MAX_ATTEMPTS} 次未能生成可用的登录编号`);
  }

  private async createAccount(
    input: RegisterInput,
    loginCode: string,
    passwordHash: string,
    timezone: string | undefined,
    meta: RequestMeta,
  ): Promise<{ response: CustomerRegisterResponse; session: IssuedSession }> {
    return this.prisma.$transaction(async (tx) => {
      // 同一 IP 的注册串行执行，使"每小时 10 个"的限制在并发请求下同样准确
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`register:${meta.ip}`}))`;
      if ((await this.recentRegistrations(tx, meta.ip)) >= REGISTRATIONS_PER_IP_PER_HOUR) {
        throw new RegistrationRateLimited();
      }

      const now = this.clock.now();
      const customer = await tx.customer.create({
        data: {
          loginCode,
          passwordHash,
          nickname: input.nickname,
          realName: input.realName,
          phone: input.phone,
          registeredIp: meta.ip,
          lastTimezone: timezone ?? null,
          passwordChangedAt: now,
          lastLoginAt: now,
          lastActiveAt: now,
          createdAt: now,
        },
      });
      await tx.conversation.create({ data: { customerId: customer.id, createdAt: now } });
      const session = await this.sessions.create(tx, customer.id, meta);
      await this.audit.log(
        {
          actorType: 'customer',
          actorId: customer.id,
          action: 'customer.registered',
          targetType: 'customer',
          targetId: customer.id,
          ip: meta.ip,
        },
        tx,
      );
      return {
        response: { loginCode: customer.loginCode, profile: toCustomerProfile(customer) },
        session,
      };
    });
  }

  private recentRegistrations(db: Prisma.TransactionClient | PrismaService, ip: string) {
    return db.customer.count({
      where: {
        registeredIp: ip,
        createdAt: { gt: new Date(this.clock.now().getTime() - HOUR_MS) },
      },
    });
  }

  private registrationRateLimited(): AppException {
    return new AppException(HttpStatus.TOO_MANY_REQUESTS, ErrorCode.RATE_LIMITED, {
      message: '注册过于频繁，请稍后再试',
      retryAfterSeconds: 3600,
    });
  }

  /**
   * 登录（接口设计第 3 节）。账号不存在、已注销、密码错误返回完全相同的结果；
   * 账号不存在时也做一次假的哈希验证，使响应时间一致。
   */
  async login(
    input: LoginInput,
    meta: RequestMeta,
  ): Promise<{ response: CustomerLoginResponse; session: IssuedSession }> {
    const loginCode = normalizeLoginCode(input.loginCode);
    await this.throttle.assertAllowed('customer', loginCode, meta.ip);

    const customer = isValidLoginCode(loginCode)
      ? await this.prisma.customer.findUnique({ where: { loginCode } })
      : null;

    if (!customer || customer.status === 'deleted') {
      await this.hasher.dummyVerify(input.password);
      await this.throttle.record('customer', loginCode, meta.ip, false, 'invalid_credentials');
      throw invalidCredentials();
    }
    if (!(await this.hasher.verify(customer.passwordHash, input.password))) {
      await this.throttle.record('customer', loginCode, meta.ip, false, 'invalid_credentials');
      throw invalidCredentials();
    }
    if (customer.status === 'disabled') {
      await this.throttle.record('customer', loginCode, meta.ip, false, 'account_disabled');
      throw new AppException(HttpStatus.FORBIDDEN, ErrorCode.ACCOUNT_DISABLED);
    }

    const rehash = this.hasher.needsRehash(customer.passwordHash)
      ? await this.hasher.hash(input.password)
      : null;
    const timezone = validTimezone(input.timezone);

    const { session, updated } = await this.prisma.$transaction(async (tx) => {
      const now = this.clock.now();
      const updated = await tx.customer.update({
        where: { id: customer.id },
        data: {
          lastLoginAt: now,
          lastActiveAt: now,
          ...(timezone ? { lastTimezone: timezone } : {}),
          ...(rehash ? { passwordHash: rehash } : {}),
        },
      });
      const session = await this.sessions.create(tx, customer.id, meta);
      return { session, updated };
    });
    await this.throttle.record('customer', loginCode, meta.ip, true);

    return {
      response: {
        profile: toCustomerProfile(updated),
        mustChangePassword: updated.mustChangePassword,
      },
      session,
    };
  }

  async logout(customerId: string, sessionId: string): Promise<void> {
    await this.sessions.revokeOne(this.prisma, customerId, sessionId, 'logout');
  }

  /** 恢复链接是否可用。按 IP 限流，防止猜测令牌。 */
  async verifyRecoveryToken(token: string, meta: RequestMeta): Promise<void> {
    await this.findUsableRecoveryToken(token, meta);
    await this.throttle.record('customer_recovery', meta.ip, meta.ip, true);
  }

  /** 用恢复链接设置新密码：链接作废，旧设备全部下线，当前设备自动登录。 */
  async completeRecovery(
    input: RecoveryCompleteInput,
    meta: RequestMeta,
  ): Promise<{ response: CustomerLoginResponse; session: IssuedSession }> {
    const record = await this.findUsableRecoveryToken(input.token, meta);
    const problem = this.policy.check(input.newPassword, {
      minLength: CUSTOMER_PASSWORD_MIN_LENGTH,
      identifiers: [loginCodeBody(record.customer.loginCode)],
    });
    if (problem) {
      throw new AppException(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED, {
        fields: { newPassword: problem },
      });
    }
    const passwordHash = await this.hasher.hash(input.newPassword);
    const timezone = validTimezone(input.timezone);

    const result = await this.prisma.$transaction(async (tx) => {
      const now = this.clock.now();
      const claimed = await tx.customerRecoveryToken.updateMany({
        where: { id: record.id, usedAt: null, revokedAt: null, expiresAt: { gt: now } },
        data: { usedAt: now },
      });
      if (claimed.count !== 1) {
        throw new AppException(HttpStatus.BAD_REQUEST, ErrorCode.RECOVERY_LINK_INVALID);
      }
      await this.sessions.revokeAll(tx, record.customerId, 'password_reset');
      const updated = await tx.customer.update({
        where: { id: record.customerId },
        data: {
          passwordHash,
          mustChangePassword: false,
          passwordChangedAt: now,
          lastLoginAt: now,
          lastActiveAt: now,
          ...(timezone ? { lastTimezone: timezone } : {}),
        },
      });
      const session = await this.sessions.create(tx, record.customerId, meta);
      await this.audit.log(
        {
          actorType: 'customer',
          actorId: record.customerId,
          action: 'customer.recovery_completed',
          targetType: 'customer',
          targetId: record.customerId,
          ip: meta.ip,
        },
        tx,
      );
      return { updated, session };
    });
    await this.throttle.record('customer_recovery', meta.ip, meta.ip, true);

    return {
      response: {
        profile: toCustomerProfile(result.updated),
        mustChangePassword: false,
      },
      session: result.session,
    };
  }

  private async findUsableRecoveryToken(token: string, meta: RequestMeta) {
    await this.throttle.assertAllowed('customer_recovery', meta.ip, meta.ip);
    const now = this.clock.now();
    const record = await this.prisma.customerRecoveryToken.findUnique({
      where: { tokenHash: sha256Hex(token) },
      include: { customer: true },
    });
    const usable =
      record !== null &&
      record.usedAt === null &&
      record.revokedAt === null &&
      record.expiresAt > now &&
      record.customer.status === 'active';
    if (!usable) {
      await this.throttle.record('customer_recovery', meta.ip, meta.ip, false, 'invalid_token');
      throw new AppException(HttpStatus.BAD_REQUEST, ErrorCode.RECOVERY_LINK_INVALID);
    }
    return record;
  }
}
