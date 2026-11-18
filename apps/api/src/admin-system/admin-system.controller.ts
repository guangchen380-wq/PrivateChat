import { Body, Controller, Get, HttpStatus, Put, Query, Req, UseGuards } from '@nestjs/common';
import {
  type AuditLogEntry,
  type AuditLogListResponse,
  ErrorCode,
  type RegistrationStatusResponse,
  registrationSettingRequestSchema,
} from '@privatechat/shared';
import type { Request } from 'express';
import { z } from 'zod';
import { AdminAuthGuard, CurrentAdmin } from '../admin-auth/admin-auth.guard.js';
import type { AdminAuth } from '../admin-auth/admin-session.service.js';
import { AuditService } from '../audit/audit.service.js';
import { AppException } from '../common/app-exception.js';
import { requestMeta } from '../common/http.js';
import { ZodPipe } from '../common/zod-body.pipe.js';
import type { AuditLog } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SettingsService } from '../settings/settings.service.js';

export const AUDIT_LOG_PAGE_SIZE = 50;

const auditLogQuerySchema = z.object({
  cursor: z
    .string()
    .regex(/^\d{1,19}$/, '分页参数无效')
    .optional(),
  action: z.string().trim().max(64).optional(),
  targetId: z.uuid('目标 ID 格式不正确').optional(),
});

function toEntry(log: AuditLog): AuditLogEntry {
  return {
    id: log.id.toString(),
    actorType: log.actorType,
    actorId: log.actorId,
    action: log.action,
    targetType: log.targetType,
    targetId: log.targetId,
    ip: log.ip,
    metadata: (log.metadata ?? {}) as Record<string, unknown>,
    createdAt: log.createdAt.toISOString(),
  };
}

@Controller('a')
@UseGuards(AdminAuthGuard)
export class AdminSystemController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
  ) {}

  @Get('settings/registration')
  async registration(): Promise<RegistrationStatusResponse> {
    return { open: await this.settings.isRegistrationOpen() };
  }

  @Put('settings/registration')
  async setRegistration(
    @CurrentAdmin() auth: AdminAuth,
    @Body(new ZodPipe(registrationSettingRequestSchema))
    body: z.output<typeof registrationSettingRequestSchema>,
    @Req() req: Request,
  ): Promise<RegistrationStatusResponse> {
    await this.prisma.$transaction(async (tx) => {
      await this.settings.setRegistrationOpen(body.open, auth.admin.id, tx);
      await this.audit.log(
        {
          actorType: 'admin',
          actorId: auth.admin.id,
          action: body.open ? 'settings.registration_opened' : 'settings.registration_closed',
          ip: requestMeta(req).ip,
        },
        tx,
      );
    });
    return { open: body.open };
  }

  /** 按 ID 倒序分页（ID 自增，与时间顺序一致）。 */
  @Get('audit-logs')
  async auditLogs(
    @Query(new ZodPipe(auditLogQuerySchema)) query: z.output<typeof auditLogQuerySchema>,
  ): Promise<AuditLogListResponse> {
    let before: bigint | undefined;
    if (query.cursor) {
      before = BigInt(query.cursor);
      if (before > 9223372036854775807n) {
        throw new AppException(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED);
      }
    }
    const rows = await this.prisma.auditLog.findMany({
      where: {
        ...(before !== undefined ? { id: { lt: before } } : {}),
        ...(query.action ? { action: query.action } : {}),
        ...(query.targetId ? { targetId: query.targetId } : {}),
      },
      orderBy: { id: 'desc' },
      take: AUDIT_LOG_PAGE_SIZE + 1,
    });
    const page = rows.slice(0, AUDIT_LOG_PAGE_SIZE);
    return {
      items: page.map(toEntry),
      nextCursor: rows.length > AUDIT_LOG_PAGE_SIZE ? page[page.length - 1]!.id.toString() : null,
    };
  }
}
