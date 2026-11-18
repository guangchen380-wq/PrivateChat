import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ADMIN_PASSWORD_MIN_LENGTH, nicknameSchema } from '@privatechat/shared';
import { AuditService } from '../audit/audit.service.js';
import { Clock } from '../common/clock.js';
import { ConfigModule } from '../config/config.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { PasswordHasher } from '../security/password-hasher.service.js';
import { SecurityModule } from '../security/security.module.js';
import { randomString, READABLE_ALPHABET } from '../security/tokens.js';

/**
 * 服务器上的管理员维护命令（不通过网页提供）：
 *   create <用户名> <服务号名称>   创建管理员，打印一次初始密码；首次登录时绑定两步验证
 *   reset-password <用户名>        生成新密码并让所有设备下线
 *   reset-mfa <用户名>             解除两步验证绑定（手机丢失时）并换新密码，下次登录重新绑定
 */
const USAGE = `用法:
  pnpm --filter @privatechat/api admin create <用户名> <服务号名称>
  pnpm --filter @privatechat/api admin reset-password <用户名>
  pnpm --filter @privatechat/api admin reset-mfa <用户名>`;

const GENERATED_PASSWORD_LENGTH = Math.max(ADMIN_PASSWORD_MIN_LENGTH, 16);
const USERNAME_PATTERN = /^[a-z0-9][a-z0-9._-]{2,63}$/;

@Module({ imports: [ConfigModule, PrismaModule, SecurityModule] })
class CliModule {}

class CliError extends Error {}

function printPassword(username: string, password: string): void {
  console.log(
    `\n管理员 ${username} 的密码（只显示这一次，请立即保存到密码管理器）：\n\n  ${password}\n`,
  );
}

async function main(argv: string[]): Promise<void> {
  const [command, rawUsername, ...rest] = argv;
  if (!command || !rawUsername) throw new CliError(USAGE);
  const username = rawUsername.toLowerCase();

  if (existsSync('.env')) process.loadEnvFile('.env');
  const app = await NestFactory.createApplicationContext(CliModule, { logger: ['error', 'warn'] });
  try {
    const prisma = app.get(PrismaService);
    const hasher = app.get(PasswordHasher);
    const audit = app.get(AuditService);
    const now = app.get(Clock).now();

    if (command === 'create') {
      if (!USERNAME_PATTERN.test(username)) {
        throw new CliError('用户名只能包含小写字母、数字和 . _ -，长度 3–64，并以字母或数字开头');
      }
      const displayName = nicknameSchema.safeParse(rest.join(' '));
      if (!displayName.success) throw new CliError('服务号名称需要 1–32 个字符');
      if (await prisma.adminUser.findUnique({ where: { username } })) {
        throw new CliError(`管理员 ${username} 已存在`);
      }
      const password = randomString(READABLE_ALPHABET, GENERATED_PASSWORD_LENGTH);
      const passwordHash = await hasher.hash(password);
      await prisma.$transaction(async (tx) => {
        const admin = await tx.adminUser.create({
          data: {
            username,
            displayName: displayName.data,
            passwordHash,
            passwordChangedAt: now,
            createdAt: now,
          },
        });
        await audit.log(
          {
            actorType: 'system',
            actorId: null,
            action: 'admin.created',
            targetType: 'admin',
            targetId: admin.id,
          },
          tx,
        );
      });
      printPassword(username, password);
      console.log('首次登录后台时会要求绑定两步验证（验证器 App）。');
      return;
    }

    const admin = await prisma.adminUser.findUnique({ where: { username } });
    if (!admin) throw new CliError(`管理员 ${username} 不存在`);

    if (command === 'reset-password') {
      const password = randomString(READABLE_ALPHABET, GENERATED_PASSWORD_LENGTH);
      const passwordHash = await hasher.hash(password);
      await prisma.$transaction(async (tx) => {
        await tx.adminUser.update({
          where: { id: admin.id },
          data: { passwordHash, passwordChangedAt: now },
        });
        const revoked = await tx.adminSession.updateMany({
          where: { adminUserId: admin.id, revokedAt: null },
          data: { revokedAt: now, revokeReason: 'password_reset' },
        });
        await audit.log(
          {
            actorType: 'system',
            actorId: null,
            action: 'admin.password_reset',
            targetType: 'admin',
            targetId: admin.id,
            metadata: { revokedSessions: revoked.count },
          },
          tx,
        );
      });
      printPassword(username, password);
      return;
    }

    if (command === 'reset-mfa') {
      // 同时换密码：否则知道旧密码的人可能抢先绑定自己的验证器
      const password = randomString(READABLE_ALPHABET, GENERATED_PASSWORD_LENGTH);
      const passwordHash = await hasher.hash(password);
      await prisma.$transaction(async (tx) => {
        await tx.adminUser.update({
          where: { id: admin.id },
          data: {
            totpSecretEnc: null,
            totpLastUsedStep: null,
            mfaEnabledAt: null,
            passwordHash,
            passwordChangedAt: now,
          },
        });
        await tx.adminRecoveryCode.updateMany({
          where: { adminUserId: admin.id, usedAt: null },
          data: { usedAt: now },
        });
        const revoked = await tx.adminSession.updateMany({
          where: { adminUserId: admin.id, revokedAt: null },
          data: { revokedAt: now, revokeReason: 'admin_revoked' },
        });
        await audit.log(
          {
            actorType: 'system',
            actorId: null,
            action: 'admin.mfa_reset',
            targetType: 'admin',
            targetId: admin.id,
            metadata: { revokedSessions: revoked.count },
          },
          tx,
        );
      });
      printPassword(username, password);
      console.log('两步验证已解除，所有设备已下线。请用上面的新密码登录并立即重新绑定。');
      return;
    }

    throw new CliError(USAGE);
  } finally {
    await app.close();
  }
}

try {
  await main(process.argv.slice(2));
} catch (error) {
  console.error(error instanceof CliError ? error.message : error);
  process.exitCode = 1;
}
