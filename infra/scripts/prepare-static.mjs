#!/usr/bin/env node
/** 构建客户站与运营站，并复制到 infra/static 供 Caddy 挂载。 */
import { readFile } from 'node:fs/promises';
import { cp, mkdir, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const require = createRequire(import.meta.url);
const sharp = require(resolve(root, 'apps/api/node_modules/sharp'));

const PWA_PNG_SIZES = [192, 512];

async function ensurePwaPngIcons(app) {
  const dir = resolve(root, `apps/${app}/public`);
  const svg = await readFile(resolve(dir, 'icon.svg'));
  for (const size of PWA_PNG_SIZES) {
    await sharp(svg).resize(size, size).png().toFile(resolve(dir, `icon-${size}.png`));
  }
}
const outCustomer = resolve(root, 'infra/static/customer');
const outAdmin = resolve(root, 'infra/static/admin');

function run(cmd, args) {
  const res = spawnSync(cmd, args, {
    cwd: root,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (res.status !== 0) process.exit(res.status ?? 1);
}

async function copyDist(app, dest) {
  const src = resolve(root, `apps/${app}/dist`);
  await rm(dest, { recursive: true, force: true });
  await mkdir(dest, { recursive: true });
  await cp(src, dest, { recursive: true });
}

run('pnpm', ['build:packages']);
await ensurePwaPngIcons('web');
await ensurePwaPngIcons('admin');
run('pnpm', ['--filter', '@privatechat/web', 'build']);
run('pnpm', ['--filter', '@privatechat/admin', 'build']);
await copyDist('web', outCustomer);
await copyDist('admin', outAdmin);
console.log(`Static files ready: ${outCustomer} , ${outAdmin}`);
