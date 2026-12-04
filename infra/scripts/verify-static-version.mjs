#!/usr/bin/env node
/** 确认 prod:static 产物含跨境 HTTP 同步版本特征（勿用 grep 4000，压缩后常为 4e3）。 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const infra = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function mainBundle(site) {
  const assets = resolve(infra, 'static', site, 'assets');
  const name = readdirSync(assets).find((f) => f.startsWith('index-') && f.endsWith('.js'));
  if (!name) throw new Error(`missing admin/web bundle under ${assets}`);
  return { path: resolve(assets, name), name };
}

function assertIncludes(site, needles) {
  const { path, name } = mainBundle(site);
  const text = readFileSync(path, 'utf8');
  for (const n of needles) {
    if (!text.includes(n)) {
      console.error(`FAIL ${site}: "${n}" not in ${name}`);
      console.error('Run: git pull && pnpm install && pnpm prod:static');
      process.exit(1);
    }
  }
  console.log(`OK ${site} (${name})`);
}

assertIncludes('admin', ['自动同步', '可先发送']);
assertIncludes('customer', ['自动同步']);