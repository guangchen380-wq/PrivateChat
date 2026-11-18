#!/usr/bin/env node
/** OPS-07（静态）：仓库中不得出现常见密钥占位外的真实密钥模式。 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

const skipDirs = new Set([
  'node_modules',
  '.git',
  'dist',
  'infra/backups',
  'infra/static',
  'data/object-storage',
]);

const skipRelPaths = new Set(['.github/workflows/ci.yml', 'infra/docker-compose.prod.yml']);

const patterns = [/AKIA[0-9A-Z]{16}/, /-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/];

let problems = [];

function walk(dir) {
  for (const name of readdirSync(dir)) {
    if (skipDirs.has(name)) continue;
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) walk(full);
    else if (st.isFile() && !name.endsWith('.png') && !name.endsWith('.jpg')) {
      const rel = relative(root, full).replace(/\\/g, '/');
      if (rel.includes('.env') && !rel.endsWith('.example')) continue;
      if (skipRelPaths.has(rel)) continue;
      if (rel.endsWith('.spec.ts') || rel.endsWith('.e2e-spec.ts')) continue;
      let text;
      try {
        text = readFileSync(full, 'utf8');
      } catch {
        continue;
      }
      for (const re of patterns) {
        if (re.test(text)) problems.push(`${rel}: matches ${re}`);
      }
      const pg = /postgresql:\/\/[^:]+:([^@\s]+)@/gi;
      let m;
      while ((m = pg.exec(text)) !== null) {
        const pwd = m[1];
        if (
          pwd.includes('${') ||
          pwd.includes('<') ||
          /^(ci-only-password|secret-password)$/i.test(pwd)
        ) {
          continue;
        }
        problems.push(`${rel}: postgresql URL with non-placeholder password`);
      }
    }
  }
}

walk(root);

if (problems.length) {
  console.error('OPS-07 静态扫描发现问题（可能是误报，请人工核实）：');
  for (const p of problems) console.error(`  - ${p}`);
  process.exit(1);
}

console.log('OPS-07 仓库密钥模式扫描通过。');
