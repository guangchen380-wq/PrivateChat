import { execSync } from 'node:child_process';
import { testDatabaseUrl } from './test-database.js';

/** 测试开始前把迁移应用到测试库（只执行未应用的迁移，不会重建数据库）。 */
export default function setup(): void {
  const url = testDatabaseUrl();
  execSync('pnpm exec prisma migrate deploy', {
    env: { ...process.env, DATABASE_URL: url },
    stdio: 'inherit',
  });
}
