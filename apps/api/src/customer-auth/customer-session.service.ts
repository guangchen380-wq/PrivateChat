import { Injectable } from '@nestjs/common';
import type { SessionInfo } from '@privatechat/shared';
import { Clock, DAY_MS, MINUTE_MS } from '../common/clock.js';
import type { RequestMeta } from '../common/http.js';
import type {
  Customer,
  CustomerSession,
  Prisma,
  SessionRevokeReason,
} from '../generated/prisma/client.js';
import { RealtimeHub } from '../chat/realtime.hub.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { describeDevice } from '../security/device-type.js';
import { generateToken, sha256Hex } from '../security/tokens.js';

export const CUSTOMER_SESSION_TTL_MS = 30 * DAY_MS;
export const CUSTOMER_SESSION_IDLE_MS = 14 * DAY_MS;
/** 最后活跃时间最多每 5 分钟写一次库，避免每个请求都写数据库。 */
const ACTIVITY_WRITE_INTERVAL_MS = 5 * MINUTE_MS;

type Db = PrismaService | Prisma.TransactionClient;

export interface CustomerAuth {
  customer: Customer;
  session: CustomerSession;
}

export interface IssuedSession {
  token: string;
  expiresAt: Date;
  sessionId: string;
}

@Injectable()
export class CustomerSessionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly realtime: RealtimeHub,
  ) {}

  async create(db: Db, customerId: string, meta: RequestMeta): Promise<IssuedSession> {
    const now = this.clock.now();
    const token = generateToken();
    const expiresAt = new Date(now.getTime() + CUSTOMER_SESSION_TTL_MS);
    const session = await db.customerSession.create({
      data: {
        customerId,
        tokenHash: sha256Hex(token),
        deviceType: describeDevice(meta.userAgent),
        userAgent: meta.userAgent,
        createdIp: meta.ip,
        lastIp: meta.ip,
        createdAt: now,
        lastActiveAt: now,
        expiresAt,
      },
    });
    return { token, expiresAt, sessionId: session.id };
  }

  /**
   * 按 Cookie 中的令牌查找有效会话。会话已撤销、过期、长时间未使用，或账号不是正常状态时返回 null。
   * 停用和注销时会撤销全部会话，这里再检查账号状态是为了多一层保护。
   */
  async authenticate(token: string, meta: RequestMeta): Promise<CustomerAuth | null> {
    const now = this.clock.now();
    const session = await this.prisma.customerSession.findUnique({
      where: { tokenHash: sha256Hex(token) },
      include: { customer: true },
    });
    if (!session || !this.isActive(session, now) || session.customer.status !== 'active') {
      return null;
    }

    if (now.getTime() - session.lastActiveAt.getTime() > ACTIVITY_WRITE_INTERVAL_MS) {
      await this.prisma.$transaction([
        this.prisma.customerSession.update({
          where: { id: session.id },
          data: { lastActiveAt: now, lastIp: meta.ip },
        }),
        this.prisma.customer.update({
          where: { id: session.customerId },
          data: { lastActiveAt: now },
        }),
      ]);
    }
    const { customer, ...rest } = session;
    return { customer, session: rest };
  }

  async listActive(customerId: string, currentSessionId: string | null): Promise<SessionInfo[]> {
    const now = this.clock.now();
    const sessions = await this.prisma.customerSession.findMany({
      where: { customerId, ...this.activeFilter(now) },
      orderBy: { lastActiveAt: 'desc' },
    });
    return sessions.map((s) => ({
      id: s.id,
      deviceType: s.deviceType,
      createdAt: s.createdAt.toISOString(),
      lastActiveAt: s.lastActiveAt.toISOString(),
      current: s.id === currentSessionId,
    }));
  }

  /** 撤销属于该客户的一个有效会话；会话不存在或不属于该客户时返回 false。 */
  async revokeOne(
    db: Db,
    customerId: string,
    sessionId: string,
    reason: SessionRevokeReason,
  ): Promise<boolean> {
    const now = this.clock.now();
    const result = await db.customerSession.updateMany({
      where: { id: sessionId, customerId, ...this.activeFilter(now) },
      data: { revokedAt: now, revokeReason: reason },
    });
    if (result.count === 1 && db === this.prisma) {
      this.realtime.disconnectCustomerBySession(sessionId, reason);
    }
    return result.count === 1;
  }

  /** 事务提交后断开对应在线 Socket（撤销登录态）。 */
  disconnectLiveSession(sessionId: string, reason: SessionRevokeReason): void {
    this.realtime.disconnectCustomerBySession(sessionId, reason);
  }

  disconnectLiveCustomer(
    customerId: string,
    reason: SessionRevokeReason,
    exceptSessionId?: string,
  ): void {
    this.realtime.disconnectCustomerByCustomerId(customerId, reason, exceptSessionId);
  }

  async revokeAll(
    db: Db,
    customerId: string,
    reason: SessionRevokeReason,
    exceptSessionId?: string,
  ): Promise<number> {
    const result = await db.customerSession.updateMany({
      where: {
        customerId,
        revokedAt: null,
        ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}),
      },
      data: { revokedAt: this.clock.now(), revokeReason: reason },
    });
    if (db === this.prisma) {
      this.realtime.disconnectCustomerByCustomerId(customerId, reason, exceptSessionId);
    }
    return result.count;
  }

  activeFilter(now: Date): Prisma.CustomerSessionWhereInput {
    return {
      revokedAt: null,
      expiresAt: { gt: now },
      lastActiveAt: { gt: new Date(now.getTime() - CUSTOMER_SESSION_IDLE_MS) },
    };
  }

  private isActive(session: CustomerSession, now: Date): boolean {
    return (
      session.revokedAt === null &&
      session.expiresAt > now &&
      now.getTime() - session.lastActiveAt.getTime() < CUSTOMER_SESSION_IDLE_MS
    );
  }
}
