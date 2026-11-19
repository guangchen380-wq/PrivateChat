import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  type AdminCustomerDetail,
  type AdminCustomerListResponse,
  type AdminCustomerNote,
  type AdminCustomerSession,
  type AdminCustomerSummary,
  adminUpdateCustomerRequestSchema,
  createAdminNoteRequestSchema,
  updateAdminNoteRequestSchema,
  CUSTOMER_LIST_PAGE_SIZE,
  customerListQuerySchema,
  ErrorCode,
  normalizeLoginCode,
  normalizePhone,
  type PasswordResetResponse,
  type RecoveryLinkResponse,
} from '@privatechat/shared';
import type { z } from 'zod';
import { AuditService } from '../audit/audit.service.js';
import { AppException } from '../common/app-exception.js';
import { Clock, HOUR_MS } from '../common/clock.js';
import { APP_CONFIG } from '../config/config.module.js';
import type { AppConfig } from '../config/env.schema.js';
import { CustomerSessionService } from '../customer-auth/customer-session.service.js';
import type { Conversation, Customer, Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { PasswordHasher } from '../security/password-hasher.service.js';
import { generateToken, randomString, READABLE_ALPHABET, sha256Hex } from '../security/tokens.js';

export const TEMPORARY_PASSWORD_LENGTH = 12;
export const RECOVERY_LINK_TTL_MS = 24 * HOUR_MS;

type ListQuery = z.output<typeof customerListQuerySchema>;
type UpdateInput = z.output<typeof adminUpdateCustomerRequestSchema>;
type CustomerWithConversation = Customer & { conversation: Conversation | null };

/** ILIKE 模式中的 % _ \ 需要转义，否则搜索 "50%" 会匹配所有含 "50" 的记录。 */
export function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`);
}

function toSummary(c: CustomerWithConversation): AdminCustomerSummary {
  return {
    id: c.id,
    loginCode: c.loginCode,
    nickname: c.nickname,
    realName: c.realName,
    phone: c.phone,
    status: c.status,
    createdAt: c.createdAt.toISOString(),
    lastActiveAt: c.lastActiveAt?.toISOString() ?? null,
    lastMessageAt: c.conversation?.lastMessageAt?.toISOString() ?? null,
    unreadCount: c.conversation?.adminUnreadCount ?? 0,
  };
}

function decodeCursor(cursor: string | undefined): number {
  if (!cursor) return 0;
  const offset = Number(cursor);
  if (!Number.isSafeInteger(offset) || offset < 0) {
    throw new AppException(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED, {
      fields: { cursor: '分页参数无效' },
    });
  }
  return offset;
}

/**
 * 运营者对客户账号的管理（PRD 4.x，接口设计第 6 节）。客户的姓名、手机号只有这里能修改；
 * 已注销的账号只读，所有修改操作返回 409。
 */
@Injectable()
export class AdminCustomersService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly customerSessions: CustomerSessionService,
    private readonly hasher: PasswordHasher,
    private readonly audit: AuditService,
  ) {}

  async list(query: ListQuery): Promise<AdminCustomerListResponse> {
    const offset = decodeCursor(query.cursor);
    const where: Prisma.CustomerWhereInput = {
      ...(query.status ? { status: query.status } : { status: { not: 'deleted' } }),
      ...(query.unreadOnly ? { conversation: { adminUnreadCount: { gt: 0 } } } : {}),
      ...(query.q ? { id: { in: await this.searchIds(query.q) } } : {}),
    };
    const orderBy: Prisma.CustomerOrderByWithRelationInput[] =
      query.sort === 'registered'
        ? [{ createdAt: 'desc' }, { id: 'desc' }]
        : query.sort === 'lastActive'
          ? [{ lastActiveAt: { sort: 'desc', nulls: 'last' } }, { id: 'desc' }]
          : [
              { conversation: { lastMessageAt: { sort: 'desc', nulls: 'last' } } },
              { createdAt: 'desc' },
              { id: 'desc' },
            ];
    const rows = await this.prisma.customer.findMany({
      where,
      orderBy,
      include: { conversation: true },
      skip: offset,
      take: CUSTOMER_LIST_PAGE_SIZE + 1,
    });
    const hasMore = rows.length > CUSTOMER_LIST_PAGE_SIZE;
    return {
      items: rows.slice(0, CUSTOMER_LIST_PAGE_SIZE).map(toSummary),
      nextCursor: hasMore ? String(offset + CUSTOMER_LIST_PAGE_SIZE) : null,
    };
  }

  /**
   * 搜索登录编号、昵称、姓名（不区分大小写的包含匹配）和手机号（只比较数字）。
   * 用参数化 SQL 写，因为需要对 LIKE 通配符转义，并对手机号做去符号比较。
   */
  private async searchIds(q: string): Promise<string[]> {
    const pattern = `%${escapeLikePattern(q)}%`;
    const codePattern = `%${escapeLikePattern(normalizeLoginCode(q))}%`;
    const digits = normalizePhone(q)?.replace(/\D/g, '') ?? null;
    const rows = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT id FROM customers
      WHERE login_code ILIKE ${codePattern}
         OR login_code ILIKE ${pattern}
         OR nickname ILIKE ${pattern}
         OR real_name ILIKE ${pattern}
         OR (${digits}::text IS NOT NULL
             AND regexp_replace(coalesce(phone, ''), '\\D', '', 'g') LIKE '%' || ${digits}::text || '%')
    `;
    return rows.map((r) => r.id);
  }

  async detail(customerId: string): Promise<AdminCustomerDetail> {
    const c = await this.findOrThrow(customerId);
    return {
      ...toSummary(c),
      conversationId: c.conversation?.id ?? '',
      lastLoginAt: c.lastLoginAt?.toISOString() ?? null,
      lastTimezone: c.lastTimezone,
      mustChangePassword: c.mustChangePassword,
      disabledAt: c.disabledAt?.toISOString() ?? null,
      disabledReason: c.disabledReason,
      deletedAt: c.deletedAt?.toISOString() ?? null,
      registeredIp: c.registeredIp,
    };
  }

  async update(
    adminId: string,
    customerId: string,
    input: UpdateInput,
    ip: string,
  ): Promise<AdminCustomerDetail> {
    await this.findMutableOrThrow(customerId);
    await this.prisma.$transaction(async (tx) => {
      await tx.customer.update({
        where: { id: customerId },
        data: {
          ...(input.nickname !== undefined ? { nickname: input.nickname } : {}),
          ...(input.realName !== undefined ? { realName: input.realName } : {}),
          ...(input.phone !== undefined ? { phone: input.phone } : {}),
        },
      });
      await this.audit.log(
        {
          actorType: 'admin',
          actorId: adminId,
          action: 'customer.profile_updated',
          targetType: 'customer',
          targetId: customerId,
          ip,
          metadata: { fields: Object.keys(input).sort().join(',') },
        },
        tx,
      );
    });
    return this.detail(customerId);
  }

  async disable(
    adminId: string,
    customerId: string,
    reason: string | undefined,
    ip: string,
  ): Promise<AdminCustomerDetail> {
    const customer = await this.findMutableOrThrow(customerId);
    if (customer.status === 'active') {
      await this.prisma.$transaction(async (tx) => {
        const now = this.clock.now();
        await tx.customer.update({
          where: { id: customerId },
          data: { status: 'disabled', disabledAt: now, disabledReason: reason || null },
        });
        const revoked = await this.customerSessions.revokeAll(tx, customerId, 'account_disabled');
        await tx.customerRecoveryToken.updateMany({
          where: { customerId, usedAt: null, revokedAt: null },
          data: { revokedAt: now },
        });
        await this.audit.log(
          {
            actorType: 'admin',
            actorId: adminId,
            action: 'customer.disabled',
            targetType: 'customer',
            targetId: customerId,
            ip,
            metadata: { revokedSessions: revoked },
          },
          tx,
        );
      });
    }
    return this.detail(customerId);
  }

  async enable(adminId: string, customerId: string, ip: string): Promise<AdminCustomerDetail> {
    const customer = await this.findMutableOrThrow(customerId);
    if (customer.status === 'disabled') {
      await this.prisma.$transaction(async (tx) => {
        await tx.customer.update({
          where: { id: customerId },
          data: { status: 'active', disabledAt: null, disabledReason: null },
        });
        await this.audit.log(
          {
            actorType: 'admin',
            actorId: adminId,
            action: 'customer.enabled',
            targetType: 'customer',
            targetId: customerId,
            ip,
          },
          tx,
        );
      });
    }
    return this.detail(customerId);
  }

  /**
   * 注销账号：客户永久无法登录，登录编号不再分配给别人；运营者端保留账号和聊天记录（D10）。
   * 必须输入该客户的登录编号确认，防止点错客户。
   */
  async delete(
    adminId: string,
    customerId: string,
    confirmLoginCode: string,
    ip: string,
  ): Promise<AdminCustomerDetail> {
    const customer = await this.findMutableOrThrow(customerId);
    if (normalizeLoginCode(confirmLoginCode) !== customer.loginCode) {
      throw new AppException(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED, {
        fields: { confirmLoginCode: '登录编号与该客户不一致' },
      });
    }
    await this.prisma.$transaction(async (tx) => {
      const now = this.clock.now();
      await tx.customer.update({
        where: { id: customerId },
        data: { status: 'deleted', deletedAt: now, deletedByAdminId: adminId },
      });
      const revoked = await this.customerSessions.revokeAll(tx, customerId, 'account_deleted');
      await tx.customerRecoveryToken.updateMany({
        where: { customerId, usedAt: null, revokedAt: null },
        data: { revokedAt: now },
      });
      await this.audit.log(
        {
          actorType: 'admin',
          actorId: adminId,
          action: 'customer.deleted',
          targetType: 'customer',
          targetId: customerId,
          ip,
          metadata: { loginCode: customer.loginCode, revokedSessions: revoked },
        },
        tx,
      );
    });
    return this.detail(customerId);
  }

  /** 生成一次性临时密码：客户的所有设备下线，下次登录必须先改密码。 */
  async resetPassword(
    adminId: string,
    customerId: string,
    ip: string,
  ): Promise<PasswordResetResponse> {
    await this.findMutableOrThrow(customerId);
    const temporaryPassword = randomString(READABLE_ALPHABET, TEMPORARY_PASSWORD_LENGTH);
    const passwordHash = await this.hasher.hash(temporaryPassword);
    await this.prisma.$transaction(async (tx) => {
      const now = this.clock.now();
      await tx.customer.update({
        where: { id: customerId },
        data: { passwordHash, mustChangePassword: true, passwordChangedAt: now },
      });
      const revoked = await this.customerSessions.revokeAll(tx, customerId, 'password_reset');
      await tx.customerRecoveryToken.updateMany({
        where: { customerId, usedAt: null, revokedAt: null },
        data: { revokedAt: now },
      });
      await this.audit.log(
        {
          actorType: 'admin',
          actorId: adminId,
          action: 'customer.password_reset',
          targetType: 'customer',
          targetId: customerId,
          ip,
          metadata: { revokedSessions: revoked },
        },
        tx,
      );
    });
    return { temporaryPassword };
  }

  /** 生成 24 小时有效的一次性恢复链接，之前未使用的链接全部作废。 */
  async createRecoveryLink(
    adminId: string,
    customerId: string,
    ip: string,
  ): Promise<RecoveryLinkResponse> {
    const customer = await this.findMutableOrThrow(customerId);
    if (customer.status !== 'active') {
      throw new AppException(HttpStatus.CONFLICT, ErrorCode.CONFLICT, {
        message: '账号已停用，请先恢复账号再生成恢复链接',
      });
    }
    const token = generateToken();
    const now = this.clock.now();
    const expiresAt = new Date(now.getTime() + RECOVERY_LINK_TTL_MS);
    await this.prisma.$transaction(async (tx) => {
      await tx.customerRecoveryToken.updateMany({
        where: { customerId, usedAt: null, revokedAt: null },
        data: { revokedAt: now },
      });
      await tx.customerRecoveryToken.create({
        data: {
          customerId,
          tokenHash: sha256Hex(token),
          expiresAt,
          createdByAdminId: adminId,
          createdAt: now,
        },
      });
      await this.audit.log(
        {
          actorType: 'admin',
          actorId: adminId,
          action: 'customer.recovery_link_created',
          targetType: 'customer',
          targetId: customerId,
          ip,
        },
        tx,
      );
    });
    // 令牌放在 # 之后：浏览器不会把它发给服务器，也不会出现在访问日志和 Referer 中
    return {
      url: `${this.config.customerOrigin}/chat/recover#${token}`,
      expiresAt: expiresAt.toISOString(),
    };
  }

  async listSessions(customerId: string): Promise<AdminCustomerSession[]> {
    await this.findOrThrow(customerId);
    const sessions = await this.prisma.customerSession.findMany({
      where: { customerId, ...this.customerSessions.activeFilter(this.clock.now()) },
      orderBy: { lastActiveAt: 'desc' },
    });
    return sessions.map((s) => ({
      id: s.id,
      deviceType: s.deviceType,
      createdAt: s.createdAt.toISOString(),
      lastActiveAt: s.lastActiveAt.toISOString(),
      lastIp: s.lastIp,
    }));
  }

  async revokeSession(
    adminId: string,
    customerId: string,
    sessionId: string,
    ip: string,
  ): Promise<void> {
    await this.findMutableOrThrow(customerId);
    await this.prisma.$transaction(async (tx) => {
      const revoked = await this.customerSessions.revokeOne(
        tx,
        customerId,
        sessionId,
        'admin_revoked',
      );
      if (!revoked) throw new AppException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND);
      await this.audit.log(
        {
          actorType: 'admin',
          actorId: adminId,
          action: 'customer.session_revoked',
          targetType: 'customer',
          targetId: customerId,
          ip,
          metadata: { sessionId },
        },
        tx,
      );
    });
    this.customerSessions.disconnectLiveSession(sessionId, 'admin_revoked');
  }

  async listNotes(customerId: string): Promise<AdminCustomerNote[]> {
    await this.findOrThrow(customerId);
    const rows = await this.prisma.customerNote.findMany({
      where: { customerId },
      orderBy: { createdAt: 'desc' },
      include: { adminUser: { select: { displayName: true } } },
    });
    return rows.map((n) => ({
      id: n.id,
      content: n.content,
      createdAt: n.createdAt.toISOString(),
      updatedAt: n.updatedAt.toISOString(),
      authorDisplayName: n.adminUser.displayName,
    }));
  }

  async createNote(
    adminId: string,
    customerId: string,
    body: z.output<typeof createAdminNoteRequestSchema>,
    ip: string,
  ): Promise<AdminCustomerNote> {
    const customer = await this.findOrThrow(customerId);
    const note = await this.prisma.$transaction(async (tx) => {
      const created = await tx.customerNote.create({
        data: { customerId: customer.id, adminUserId: adminId, content: body.content },
        include: { adminUser: { select: { displayName: true } } },
      });
      await this.audit.log(
        {
          actorType: 'admin',
          actorId: adminId,
          action: 'customer.note_created',
          targetType: 'customer',
          targetId: customerId,
          ip,
          metadata: { noteId: created.id },
        },
        tx,
      );
      return created;
    });
    return {
      id: note.id,
      content: note.content,
      createdAt: note.createdAt.toISOString(),
      updatedAt: note.updatedAt.toISOString(),
      authorDisplayName: note.adminUser.displayName,
    };
  }

  async updateNote(
    adminId: string,
    customerId: string,
    noteId: string,
    body: z.output<typeof updateAdminNoteRequestSchema>,
    ip: string,
  ): Promise<AdminCustomerNote> {
    await this.findOrThrow(customerId);
    const existing = await this.prisma.customerNote.findFirst({
      where: { id: noteId, customerId },
      include: { adminUser: { select: { displayName: true } } },
    });
    if (!existing) throw new AppException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND);
    const note = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.customerNote.update({
        where: { id: noteId },
        data: { content: body.content },
        include: { adminUser: { select: { displayName: true } } },
      });
      await this.audit.log(
        {
          actorType: 'admin',
          actorId: adminId,
          action: 'customer.note_updated',
          targetType: 'customer',
          targetId: customerId,
          ip,
          metadata: { noteId },
        },
        tx,
      );
      return updated;
    });
    return {
      id: note.id,
      content: note.content,
      createdAt: note.createdAt.toISOString(),
      updatedAt: note.updatedAt.toISOString(),
      authorDisplayName: note.adminUser.displayName,
    };
  }

  async deleteNote(adminId: string, customerId: string, noteId: string, ip: string): Promise<void> {
    await this.findOrThrow(customerId);
    const existing = await this.prisma.customerNote.findFirst({
      where: { id: noteId, customerId },
    });
    if (!existing) throw new AppException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND);
    await this.prisma.$transaction(async (tx) => {
      await tx.customerNote.delete({ where: { id: noteId } });
      await this.audit.log(
        {
          actorType: 'admin',
          actorId: adminId,
          action: 'customer.note_deleted',
          targetType: 'customer',
          targetId: customerId,
          ip,
          metadata: { noteId },
        },
        tx,
      );
    });
  }

  async revokeAllSessions(adminId: string, customerId: string, ip: string): Promise<number> {
    await this.findMutableOrThrow(customerId);
    const revoked = await this.prisma.$transaction(async (tx) => {
      const count = await this.customerSessions.revokeAll(tx, customerId, 'admin_revoked');
      await this.audit.log(
        {
          actorType: 'admin',
          actorId: adminId,
          action: 'customer.sessions_revoked_all',
          targetType: 'customer',
          targetId: customerId,
          ip,
          metadata: { revokedSessions: count },
        },
        tx,
      );
      return count;
    });
    if (revoked > 0) {
      this.customerSessions.disconnectLiveCustomer(customerId, 'admin_revoked');
    }
    return revoked;
  }

  private async findOrThrow(customerId: string): Promise<CustomerWithConversation> {
    const customer = await this.prisma.customer.findUnique({
      where: { id: customerId },
      include: { conversation: true },
    });
    if (!customer) throw new AppException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND);
    return customer;
  }

  private async findMutableOrThrow(customerId: string): Promise<CustomerWithConversation> {
    const customer = await this.findOrThrow(customerId);
    if (customer.status === 'deleted') {
      throw new AppException(HttpStatus.CONFLICT, ErrorCode.ACCOUNT_DELETED);
    }
    return customer;
  }
}
