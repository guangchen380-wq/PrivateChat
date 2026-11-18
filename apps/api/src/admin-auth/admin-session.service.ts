import { Injectable } from '@nestjs/common';
import type { SessionInfo } from '@privatechat/shared';
import { Clock, DAY_MS, MINUTE_MS } from '../common/clock.js';
import type { RequestMeta } from '../common/http.js';
import type {
  AdminSession,
  AdminUser,
  Prisma,
  SessionRevokeReason,
} from '../generated/prisma/client.js';
import { RealtimeHub } from '../chat/realtime.hub.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { describeDevice } from '../security/device-type.js';
import { generateToken, sha256Hex } from '../security/tokens.js';

export const ADMIN_SESSION_TTL_MS = 30 * DAY_MS;
export const ADMIN_SESSION_IDLE_MS = 7 * DAY_MS;
/** 只通过了密码验证、等待 MFA 的临时会话有效期。 */
export const ADMIN_PENDING_TTL_MS = 5 * MINUTE_MS;
/** 敏感操作前重新验证 MFA 后的有效期。 */
export const ADMIN_REAUTH_TTL_MS = 10 * MINUTE_MS;
const ACTIVITY_WRITE_INTERVAL_MS = 5 * MINUTE_MS;

type Db = PrismaService | Prisma.TransactionClient;

export interface AdminAuth {
  admin: AdminUser;
  session: AdminSession;
}

export interface IssuedAdminSession {
  token: string;
  expiresAt: Date;
}

@Injectable()
export class AdminSessionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly realtime: RealtimeHub,
  ) {}

  async createPending(adminUserId: string, meta: RequestMeta): Promise<IssuedAdminSession> {
    const now = this.clock.now();
    const token = generateToken();
    const expiresAt = new Date(now.getTime() + ADMIN_PENDING_TTL_MS);
    await this.prisma.adminSession.create({
      data: {
        adminUserId,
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
    return { token, expiresAt };
  }

  /** MFA 通过后把临时会话升级为正式会话，并更换令牌（防止会话固定攻击）。 */
  async promote(db: Db, sessionId: string): Promise<IssuedAdminSession> {
    const now = this.clock.now();
    const token = generateToken();
    const expiresAt = new Date(now.getTime() + ADMIN_SESSION_TTL_MS);
    await db.adminSession.update({
      where: { id: sessionId },
      data: {
        tokenHash: sha256Hex(token),
        mfaVerifiedAt: now,
        reauthAt: now,
        lastActiveAt: now,
        expiresAt,
      },
    });
    return { token, expiresAt };
  }

  /** `stage` 为 pending 时只接受尚未通过 MFA 的临时会话，为 full 时只接受正式会话。 */
  async authenticate(
    token: string,
    stage: 'pending' | 'full',
    meta: RequestMeta,
  ): Promise<AdminAuth | null> {
    const now = this.clock.now();
    const session = await this.prisma.adminSession.findUnique({
      where: { tokenHash: sha256Hex(token) },
      include: { adminUser: true },
    });
    if (!session || session.revokedAt !== null || session.expiresAt <= now) return null;
    if (stage === 'pending' && session.mfaVerifiedAt !== null) return null;
    if (stage === 'full') {
      if (session.mfaVerifiedAt === null) return null;
      if (now.getTime() - session.lastActiveAt.getTime() >= ADMIN_SESSION_IDLE_MS) return null;
      if (now.getTime() - session.lastActiveAt.getTime() > ACTIVITY_WRITE_INTERVAL_MS) {
        await this.prisma.adminSession.update({
          where: { id: session.id },
          data: { lastActiveAt: now, lastIp: meta.ip },
        });
      }
    }
    const { adminUser, ...rest } = session;
    return { admin: adminUser, session: rest };
  }

  hasRecentReauth(session: AdminSession): boolean {
    return (
      session.reauthAt !== null &&
      this.clock.now().getTime() - session.reauthAt.getTime() < ADMIN_REAUTH_TTL_MS
    );
  }

  async markReauth(sessionId: string): Promise<void> {
    await this.prisma.adminSession.update({
      where: { id: sessionId },
      data: { reauthAt: this.clock.now() },
    });
  }

  async listActive(adminUserId: string, currentSessionId: string): Promise<SessionInfo[]> {
    const now = this.clock.now();
    const sessions = await this.prisma.adminSession.findMany({
      where: { adminUserId, ...this.activeFilter(now) },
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

  async revokeOne(
    db: Db,
    adminUserId: string,
    sessionId: string,
    reason: SessionRevokeReason,
  ): Promise<boolean> {
    const result = await db.adminSession.updateMany({
      where: { id: sessionId, adminUserId, revokedAt: null },
      data: { revokedAt: this.clock.now(), revokeReason: reason },
    });
    if (result.count === 1 && db === this.prisma) {
      this.realtime.disconnectAdminSession(sessionId, reason);
    }
    return result.count === 1;
  }

  async revokeAll(
    db: Db,
    adminUserId: string,
    reason: SessionRevokeReason,
    exceptSessionId?: string,
  ): Promise<number> {
    const result = await db.adminSession.updateMany({
      where: {
        adminUserId,
        revokedAt: null,
        ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}),
      },
      data: { revokedAt: this.clock.now(), revokeReason: reason },
    });
    if (db === this.prisma) {
      this.realtime.disconnectAdminByUserId(adminUserId, reason, exceptSessionId);
    }
    return result.count;
  }

  private activeFilter(now: Date): Prisma.AdminSessionWhereInput {
    return {
      revokedAt: null,
      mfaVerifiedAt: { not: null },
      expiresAt: { gt: now },
      lastActiveAt: { gt: new Date(now.getTime() - ADMIN_SESSION_IDLE_MS) },
    };
  }
}
