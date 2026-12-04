#!/usr/bin/env node
/**
 * 将本地 APK 上传到 VPS 并执行 prod:static（需本机可 SSH 登录）。
 * 用法：DEPLOY_SSH=root@66.245.222.254 pnpm deploy:apk
 */
import { existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const apk = resolve(root, 'apps/web/public/downloads/privatechat-customer.apk');
const remote = process.env.DEPLOY_SSH ?? 'root@66.245.222.254';
const remoteDir = process.env.DEPLOY_PATH ?? '/opt/privatechat';

if (!existsSync(apk)) {
  console.error('未找到 APK，请先执行 pnpm generate:apk');
  process.exit(1);
}

const remoteFile = `${remote}:${remoteDir}/apps/web/public/downloads/privatechat-customer.apk`;

console.log('上传', apk, '→', remoteFile);
execFileSync('scp', [apk, remoteFile], { stdio: 'inherit' });

console.log('远程执行 prod:static 与 restart caddy…');
const cmd = `cd ${remoteDir} && pnpm prod:static && docker compose -f infra/docker-compose.prod.yml --env-file infra/.env.production restart caddy`;
execFileSync('ssh', [remote, cmd], { stdio: 'inherit' });

console.log('完成。请在手机访问 /download 验证下载。');