#!/usr/bin/env node
/**
 * 数据库逻辑备份：pg_dump → gzip → 本地目录；可选上传异地 S3 桶（OPS-03 异地副本）。
 * 用法：在装有 docker 的服务器上，且 compose 正在运行：
 *   node infra/scripts/backup-database.mjs
 * 环境变量见 infra/.env.production
 */
import { createWriteStream } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { createGzip } from 'node:zlib';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { pipeline } from 'node:stream/promises';
import { createRequire } from 'node:module';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const require = createRequire(resolve(root, 'apps/api/package.json'));
const { S3Client, PutObjectCommand } = require('@aws-sdk/client-s3');
const backupDir = resolve(root, 'infra/backups');

const {
  POSTGRES_USER = 'privatechat',
  POSTGRES_DB = 'privatechat',
  POSTGRES_PASSWORD,
  BACKUP_S3_ENDPOINT,
  BACKUP_S3_REGION = 'us-east-1',
  BACKUP_S3_BUCKET,
  BACKUP_S3_ACCESS_KEY_ID,
  BACKUP_S3_SECRET_ACCESS_KEY,
} = process.env;

if (!POSTGRES_PASSWORD) {
  console.error('缺少 POSTGRES_PASSWORD');
  process.exit(1);
}

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const fileName = `privatechat-${stamp}.sql.gz`;
const outPath = resolve(backupDir, fileName);

await mkdir(backupDir, { recursive: true });

const args = [
  'compose',
  '-f',
  'infra/docker-compose.prod.yml',
  '--env-file',
  'infra/.env.production',
  'exec',
  '-T',
  '-e',
  `PGPASSWORD=${POSTGRES_PASSWORD}`,
  'postgres',
  'pg_dump',
  '-U',
  POSTGRES_USER,
  '-d',
  POSTGRES_DB,
  '--no-owner',
  '--format=plain',
];

const child = spawn('docker', args, { cwd: root, stdio: ['ignore', 'pipe', 'inherit'] });
const gzip = createGzip();
const out = createWriteStream(outPath);

try {
  await pipeline(child.stdout, gzip, out);
  const exit = await new Promise((resolveExit) => {
    child.on('close', resolveExit);
  });
  if (exit !== 0) {
    console.error(`pg_dump 退出码 ${exit}`);
    process.exit(exit ?? 1);
  }
} catch (err) {
  console.error(err);
  process.exit(1);
}

console.log(`Backup written: ${outPath}`);

const canUpload =
  BACKUP_S3_BUCKET && BACKUP_S3_ACCESS_KEY_ID && BACKUP_S3_SECRET_ACCESS_KEY && BACKUP_S3_ENDPOINT;

if (!canUpload) {
  console.log('未配置 BACKUP_S3_*，跳过异地上传');
  process.exit(0);
}

const client = new S3Client({
  region: BACKUP_S3_REGION,
  endpoint: BACKUP_S3_ENDPOINT,
  credentials: {
    accessKeyId: BACKUP_S3_ACCESS_KEY_ID,
    secretAccessKey: BACKUP_S3_SECRET_ACCESS_KEY,
  },
  forcePathStyle: true,
});

const body = await import('node:fs').then((fs) => fs.promises.readFile(outPath));
await client.send(
  new PutObjectCommand({
    Bucket: BACKUP_S3_BUCKET,
    Key: `postgres/${fileName}`,
    Body: body,
    ContentType: 'application/gzip',
  }),
);
console.log(`Uploaded to s3://${BACKUP_S3_BUCKET}/postgres/${fileName}`);
