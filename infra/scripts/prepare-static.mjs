#!/usr/bin/env node
/** 构建客户站与运营站，并复制到 infra/static 供 Caddy 挂载。 */
import { cp, mkdir, rm } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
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
run('pnpm', ['--filter', '@privatechat/web', 'build']);
run('pnpm', ['--filter', '@privatechat/admin', 'build']);
await copyDist('web', outCustomer);
await copyDist('admin', outAdmin);
console.log(`Static files ready: ${outCustomer} , ${outAdmin}`);
