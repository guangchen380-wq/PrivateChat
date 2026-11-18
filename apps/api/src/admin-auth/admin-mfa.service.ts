import { Inject, Injectable } from '@nestjs/common';
import { LOGIN_CODE_ALPHABET } from '@privatechat/shared';
import { AuditService } from '../audit/audit.service.js';
import { Clock } from '../common/clock.js';
import { APP_CONFIG } from '../config/config.module.js';
import type { AppConfig } from '../config/env.schema.js';
import type { AdminUser, Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { decryptSecret, encryptSecret } from '../security/secret-box.js';
import { randomString, sha256Hex } from '../security/tokens.js';
import { generateTotpSecret, otpauthUrl, verifyTotp } from '../security/totp.js';

export const RECOVERY_CODE_COUNT = 10;
const RECOVERY_CODE_LENGTH = 10;
export const TOTP_ISSUER = 'PrivateChat';

type Db = PrismaService | Prisma.TransactionClient;

/** 恢复码显示为 XXXXX-XXXXX；输入时忽略大小写、空格和横线。 */
export function normalizeRecoveryCode(input: string): string {
  return input.replace(/[\s-]/g, '').toUpperCase();
}

function formatRecoveryCode(code: string): string {
  return `${code.slice(0, 5)}-${code.slice(5)}`;
}

@Injectable()
export class AdminMfaService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly audit: AuditService,
  ) {}

  /** 生成新的待绑定密钥（覆盖之前未确认的密钥）。MFA 已启用时不允许调用。 */
  async beginSetup(admin: AdminUser): Promise<{ otpauthUrl: string; secret: Buffer }> {
    const secret = generateTotpSecret();
    await this.prisma.adminUser.update({
      where: { id: admin.id },
      data: {
        totpSecretEnc: new Uint8Array(encryptSecret(this.config.totpEncryptionKey, secret)),
        totpLastUsedStep: null,
      },
    });
    return { otpauthUrl: otpauthUrl(TOTP_ISSUER, admin.username, secret), secret };
  }

  /**
   * 校验 6 位 TOTP 验证码；成功时记录时间步，同一个验证码不能再用第二次。
   * 用条件更新实现，两个请求同时提交同一个验证码时只有一个能成功。
   */
  async verifyTotp(db: Db, admin: AdminUser, code: string): Promise<boolean> {
    if (!admin.totpSecretEnc) return false;
    const secret = decryptSecret(this.config.totpEncryptionKey, Buffer.from(admin.totpSecretEnc));
    const lastUsed = admin.totpLastUsedStep === null ? null : Number(admin.totpLastUsedStep);
    const step = verifyTotp(secret, code, this.clock.now(), lastUsed);
    if (step === null) return false;
    const claimed = await db.adminUser.updateMany({
      where: {
        id: admin.id,
        OR: [{ totpLastUsedStep: null }, { totpLastUsedStep: { lt: BigInt(step) } }],
      },
      data: { totpLastUsedStep: BigInt(step) },
    });
    return claimed.count === 1;
  }

  /** 校验一次性恢复码；成功后该恢复码立即作废。 */
  async useRecoveryCode(db: Db, admin: AdminUser, code: string, ip: string): Promise<boolean> {
    const normalized = normalizeRecoveryCode(code);
    if (normalized.length !== RECOVERY_CODE_LENGTH) return false;
    const claimed = await db.adminRecoveryCode.updateMany({
      where: { adminUserId: admin.id, codeHash: sha256Hex(normalized), usedAt: null },
      data: { usedAt: this.clock.now() },
    });
    if (claimed.count !== 1) return false;
    const remaining = await db.adminRecoveryCode.count({
      where: { adminUserId: admin.id, usedAt: null },
    });
    await this.audit.log(
      {
        actorType: 'admin',
        actorId: admin.id,
        action: 'admin.recovery_code_used',
        targetType: 'admin',
        targetId: admin.id,
        ip,
        metadata: { remaining },
      },
      db,
    );
    return true;
  }

  /** 6 位数字按 TOTP 校验，其他格式按恢复码校验。 */
  async verifyAnyCode(db: Db, admin: AdminUser, code: string, ip: string): Promise<boolean> {
    return /^\d{6}$/.test(code)
      ? this.verifyTotp(db, admin, code)
      : this.useRecoveryCode(db, admin, code, ip);
  }

  /** 启用 MFA 并生成新的恢复码（旧恢复码全部作废）。返回的明文恢复码只显示这一次。 */
  async enable(db: Db, admin: AdminUser): Promise<string[]> {
    const now = this.clock.now();
    const codes = Array.from({ length: RECOVERY_CODE_COUNT }, () =>
      randomString(LOGIN_CODE_ALPHABET, RECOVERY_CODE_LENGTH),
    );
    await db.adminRecoveryCode.updateMany({
      where: { adminUserId: admin.id, usedAt: null },
      data: { usedAt: now },
    });
    await db.adminRecoveryCode.createMany({
      data: codes.map((c) => ({ adminUserId: admin.id, codeHash: sha256Hex(c), createdAt: now })),
    });
    await db.adminUser.update({ where: { id: admin.id }, data: { mfaEnabledAt: now } });
    return codes.map(formatRecoveryCode);
  }
}
