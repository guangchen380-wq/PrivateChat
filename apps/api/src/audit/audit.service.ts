import { Injectable } from '@nestjs/common';
import { Clock } from '../common/clock.js';
import type { ActorType, Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

export interface AuditEntry {
  actorType: ActorType;
  actorId: string | null;
  action: string;
  targetType?: string;
  targetId?: string;
  ip?: string | null;
  metadata?: Record<string, string | number | boolean | null>;
}

/** 审计元数据中禁止出现的字段名，防止密码、令牌被误写进日志。 */
const FORBIDDEN_METADATA_KEY = /password|token|secret|recovery_?code|totp/i;

type Db = PrismaService | Prisma.TransactionClient;

@Injectable()
export class AuditService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
  ) {}

  /** 传入事务客户端时与业务修改在同一事务中写入，保证"操作成功就一定有审计记录"。 */
  async log(entry: AuditEntry, db: Db = this.prisma): Promise<void> {
    const metadata = entry.metadata ?? {};
    for (const key of Object.keys(metadata)) {
      if (FORBIDDEN_METADATA_KEY.test(key)) {
        throw new Error(`审计元数据不得包含敏感字段：${key}`);
      }
    }
    await db.auditLog.create({
      data: {
        actorType: entry.actorType,
        actorId: entry.actorId,
        action: entry.action,
        targetType: entry.targetType ?? null,
        targetId: entry.targetId ?? null,
        ip: entry.ip ?? null,
        metadata,
        createdAt: this.clock.now(),
      },
    });
  }
}
