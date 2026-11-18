// 验收用例 NET-01：前端不得引用任何第三方资源。
// 在中国大陆被阻断或不稳定的服务一旦被引用，会导致运营者无法正常使用。
// 用法：先 pnpm build，再 pnpm check:external。
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative } from 'node:path';

const ROOT = process.cwd();
const APPS = ['apps/web', 'apps/admin'];

/** 任何文件中出现都算失败的域名。 */
const BLOCKED_DOMAINS = [
  'google.com',
  'googleapis.com',
  'gstatic.com',
  'google-analytics.com',
  'googletagmanager.com',
  'recaptcha.net',
  'firebaseio.com',
  'firebaseapp.com',
  'cloudflare.com',
  'cloudflareinsights.com',
  'jsdelivr.net',
  'unpkg.com',
  'cdnjs.com',
  'bootcdn.net',
  'facebook.net',
  'facebook.com',
  'twitter.com',
  'sentry.io',
];

/**
 * 脚本中允许出现的外部地址：只是文本（XML 命名空间、错误说明链接），浏览器不会请求它们。
 * 新增条目前必须确认该地址不会被加载。
 */
const SCRIPT_TEXT_ALLOWLIST = [
  'www.w3.org',
  'react.dev',
  'reactjs.org',
  'reactrouter.com',
  // zod 生成 JSON Schema 时写入的 $schema 标识
  'json-schema.org',
  // socket.io-client / workbox 打包产物中的说明文字，运行时仅连接本站 /socket.io
  'github.com',
  'socket.io',
  'bit.ly',
];

const LOCAL_HOSTS = ['localhost', '127.0.0.1'];
// 协议相对地址只在引号、括号、等号或空白之后才算网址，避免把正则字面量（如 /x\//i.test）误判
const URL_PATTERN = /(?:https?:|(?<=["'`(=\s]))\/\/([a-z0-9-]+(?:\.[a-z0-9-]+)+)(?::\d+)?/gi;
const CSS_COMMENT = /\/\*[\s\S]*?\*\//g;
const SCANNED_EXTENSIONS = new Set([
  '.html',
  '.css',
  '.js',
  '.mjs',
  '.ts',
  '.tsx',
  '.json',
  '.webmanifest',
]);

function walk(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return walk(full);
    return SCANNED_EXTENSIONS.has(extname(name)) ? [full] : [];
  });
}

function isBlocked(host) {
  return BLOCKED_DOMAINS.some((domain) => host === domain || host.endsWith(`.${domain}`));
}

function isAllowedInScript(host) {
  return [...LOCAL_HOSTS, ...SCRIPT_TEXT_ALLOWLIST].some(
    (allowed) => host === allowed || host.endsWith(`.${allowed}`),
  );
}

const problems = [];
let scannedFiles = 0;

for (const app of APPS) {
  const distDir = join(ROOT, app, 'dist');
  if (!existsSync(distDir)) {
    problems.push(`${app}/dist 不存在，请先运行 pnpm build`);
    continue;
  }
  const files = [
    ...walk(distDir),
    ...walk(join(ROOT, app, 'src')),
    ...walk(join(ROOT, app, 'public')),
    join(ROOT, app, 'index.html'),
  ].filter((file) => existsSync(file));

  for (const file of files) {
    scannedFiles += 1;
    const raw = readFileSync(file, 'utf8');
    const ext = extname(file);
    const where = relative(ROOT, file);
    const isScript = ext === '.js' || ext === '.mjs' || ext === '.ts' || ext === '.tsx';

    const lowered = raw.toLowerCase();
    for (const domain of BLOCKED_DOMAINS) {
      if (lowered.includes(domain)) problems.push(`${where}: 出现了被禁止的域名 ${domain}`);
    }

    // CSS 注释（如许可证声明）不会触发任何加载
    const content = ext === '.css' ? raw.replace(CSS_COMMENT, '') : raw;
    for (const match of content.matchAll(URL_PATTERN)) {
      const host = (match[1] ?? '').toLowerCase();
      if (isBlocked(host)) {
        continue;
      } else if (LOCAL_HOSTS.includes(host)) {
        continue;
      } else if (!isScript || !isAllowedInScript(host)) {
        problems.push(`${where}: 引用了外部地址 ${host}`);
      }
    }
  }
}

if (problems.length > 0) {
  console.error(`NET-01 未通过，发现 ${problems.length} 处问题：`);
  for (const problem of [...new Set(problems)]) console.error(`  - ${problem}`);
  process.exit(1);
}

console.log(`NET-01 通过：扫描 ${scannedFiles} 个文件，未发现第三方资源引用。`);
