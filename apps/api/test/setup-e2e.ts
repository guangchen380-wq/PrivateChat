import 'reflect-metadata';
import { existsSync } from 'node:fs';

if (existsSync('.env')) {
  process.loadEnvFile('.env');
}

const testUrl = process.env.DATABASE_URL_TEST;
if (!testUrl) {
  throw new Error('接口测试需要设置 DATABASE_URL_TEST（专用测试数据库）');
}
if (!/\/privatechat_test(\?|$)/.test(testUrl)) {
  throw new Error('DATABASE_URL_TEST 必须指向名为 privatechat_test 的测试数据库');
}

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = testUrl;
