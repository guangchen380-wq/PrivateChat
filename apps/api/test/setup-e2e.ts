import 'reflect-metadata';
import os from 'node:os';
import path from 'node:path';
import { testDatabaseUrl } from './test-database.js';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = testDatabaseUrl();
process.env.LOG_LEVEL = process.env.TEST_LOG_LEVEL ?? 'silent';
// 测试使用固定配置，不受本机 .env 影响
process.env.CUSTOMER_ORIGIN = 'http://chat.test';
process.env.ADMIN_ORIGIN = 'http://admin.test';
process.env.TRUST_PROXY = 'loopback';
process.env.TOTP_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
// 降低哈希成本只为让上千次注册的测试在合理时间内完成；生产环境的配置校验禁止这样设置
process.env.ARGON2_MEMORY_KIB = '1024';
process.env.ARGON2_TIME_COST = '1';
process.env.STORAGE_DRIVER = 'local';
process.env.STORAGE_LOCAL_ROOT = path.join(os.tmpdir(), `privatechat-storage-${process.pid}`);
