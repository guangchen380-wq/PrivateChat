import { HttpStatus, Injectable } from '@nestjs/common';
import { ErrorCode } from '@privatechat/shared';
import { AppException } from '../common/app-exception.js';
import { Clock, HOUR_MS, MINUTE_MS } from '../common/clock.js';
import type { AuthRealm } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

export const THROTTLE = {
  /** 同一 IP 每分钟最多尝试次数（同一认证体系内）。 */
  ipPerMinute: 10,
  /** "编号 + IP"连续失败次数达到后锁定。 */
  consecutiveFailures: 5,
  /** 同一编号 1 小时内累计失败次数达到后锁定（不论来自哪些 IP）。 */
  hourlyFailures: 20,
  lockMs: 15 * MINUTE_MS,
} as const;

/** 因限流或锁定被直接拒绝的尝试：计入 IP 频率，但不计入密码失败次数。 */
const BLOCKED_REASONS = ['rate_limited', 'locked'];

/**
 * 登录防暴力破解（规则见 PRD 3.5）。全部基于 login_attempts 表计算，服务重启后仍然有效。
 * 锁定按"编号 + IP"计算，攻击者从其他 IP 输错密码不会把真正的用户锁在外面。
 */
@Injectable()
export class LoginThrottle {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
  ) {}

  /** 依次检查 IP 频率和账号锁定；被拦截时记录这次尝试并抛出 429。 */
  async assertAllowed(realm: AuthRealm, identifier: string, ip: string): Promise<void> {
    const now = this.clock.now();

    const recentByIp = await this.prisma.loginAttempt.findMany({
      where: { realm, ip, createdAt: { gt: new Date(now.getTime() - MINUTE_MS) } },
      orderBy: { createdAt: 'asc' },
      select: { createdAt: true },
      take: THROTTLE.ipPerMinute,
    });
    if (recentByIp.length >= THROTTLE.ipPerMinute) {
      const oldest = recentByIp[0]!.createdAt.getTime();
      await this.record(realm, identifier, ip, false, 'rate_limited');
      throw this.tooMany(ErrorCode.RATE_LIMITED, oldest + MINUTE_MS - now.getTime());
    }

    const lockedUntil = await this.lockedUntil(realm, identifier, ip, now);
    if (lockedUntil !== null) {
      await this.record(realm, identifier, ip, false, 'locked');
      throw this.tooMany(ErrorCode.AUTH_LOCKED, lockedUntil - now.getTime());
    }
  }

  async record(
    realm: AuthRealm,
    identifier: string,
    ip: string,
    success: boolean,
    failureReason: string | null = null,
  ): Promise<void> {
    await this.prisma.loginAttempt.create({
      data: {
        realm,
        identifier: identifier.slice(0, 64),
        ip,
        success,
        failureReason,
        createdAt: this.clock.now(),
      },
    });
  }

  private async lockedUntil(
    realm: AuthRealm,
    identifier: string,
    ip: string,
    now: Date,
  ): Promise<number | null> {
    const counted = {
      OR: [{ failureReason: null }, { failureReason: { notIn: BLOCKED_REASONS } }],
    };

    const lastFromIp = await this.prisma.loginAttempt.findMany({
      where: { realm, identifier, ip, ...counted },
      orderBy: { createdAt: 'desc' },
      select: { success: true, createdAt: true },
      take: THROTTLE.consecutiveFailures,
    });
    if (lastFromIp.length === THROTTLE.consecutiveFailures && lastFromIp.every((a) => !a.success)) {
      const until = lastFromIp[0]!.createdAt.getTime() + THROTTLE.lockMs;
      if (until > now.getTime()) return until;
    }

    const hourlyFailures = await this.prisma.loginAttempt.findMany({
      where: {
        realm,
        identifier,
        success: false,
        createdAt: { gt: new Date(now.getTime() - HOUR_MS) },
        ...counted,
      },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
      take: THROTTLE.hourlyFailures,
    });
    if (hourlyFailures.length >= THROTTLE.hourlyFailures) {
      const until = hourlyFailures[0]!.createdAt.getTime() + THROTTLE.lockMs;
      if (until > now.getTime()) return until;
    }
    return null;
  }

  private tooMany(code: ErrorCode, remainingMs: number): AppException {
    return new AppException(HttpStatus.TOO_MANY_REQUESTS, code, {
      retryAfterSeconds: Math.max(1, Math.ceil(remainingMs / 1000)),
    });
  }
}
