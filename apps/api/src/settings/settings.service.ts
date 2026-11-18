import { Injectable } from '@nestjs/common';
import { Clock } from '../common/clock.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

const REGISTRATION_OPEN = 'registration_open';

type Db = PrismaService | Prisma.TransactionClient;

@Injectable()
export class SettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
  ) {}

  /** 没有设置过时默认开放注册。 */
  async isRegistrationOpen(db: Db = this.prisma): Promise<boolean> {
    const row = await db.systemSetting.findUnique({ where: { key: REGISTRATION_OPEN } });
    return row === null ? true : row.value === true;
  }

  async setRegistrationOpen(open: boolean, adminId: string, db: Db = this.prisma): Promise<void> {
    const now = this.clock.now();
    await db.systemSetting.upsert({
      where: { key: REGISTRATION_OPEN },
      create: { key: REGISTRATION_OPEN, value: open, updatedByAdminId: adminId, updatedAt: now },
      update: { value: open, updatedByAdminId: adminId, updatedAt: now },
    });
  }
}
