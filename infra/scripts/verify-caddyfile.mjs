#!/usr/bin/env node
/** OPS-05（静态）：确认 Caddy 配置含 HSTS、CSP 与 API 反代。 */
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const caddyfile = resolve(dirname(fileURLToPath(import.meta.url)), '../caddy/Caddyfile');
const text = readFileSync(caddyfile, 'utf8');

const required = [
  'Strict-Transport-Security',
  'Content-Security-Policy',
  'X-Content-Type-Options',
  'reverse_proxy api:3000',
  '/socket.io',
  '{$CUSTOMER_DOMAIN}',
  '{$ADMIN_DOMAIN}',
];

const missing = required.filter((needle) => !text.includes(needle));
if (missing.length > 0) {
  console.error('Caddyfile 缺少生产安全项：');
  for (const m of missing) console.error(`  - ${m}`);
  process.exit(1);
}

console.log('Caddyfile 生产安全检查通过。');
