import { existsSync } from 'node:fs';

/** 读取并校验测试数据库地址：必须是名为 privatechat_test 的库，防止误清空开发或正式数据。 */
export function testDatabaseUrl(): string {
  if (existsSync('.env')) process.loadEnvFile('.env');
  const url = process.env.DATABASE_URL_TEST;
  if (!url) throw new Error('接口测试需要设置 DATABASE_URL_TEST（专用测试数据库）');
  if (!/\/privatechat_test(\?|$)/.test(url)) {
    throw new Error('DATABASE_URL_TEST 必须指向名为 privatechat_test 的测试数据库');
  }
  return url;
}
