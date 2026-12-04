#!/usr/bin/env node
/**
 * 通过 PWABuilder CloudAPK 生成测试 APK → apps/web/public/downloads/privatechat-customer.apk
 * 线上 manifest 不可达时，可用 GitHub 上的 pwabuilder-manifest.webmanifest（需已 push）。
 */
import { readFile, mkdir, readdir, rm, stat } from 'node:fs/promises';
import { createReadStream, createWriteStream } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { execFileSync } from 'node:child_process';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const manifestPath = resolve(root, 'infra/static/customer/manifest.webmanifest');
const outDir = resolve(root, 'apps/web/public/downloads');
const outApk = resolve(outDir, 'privatechat-customer.apk');
const host = process.env.PWA_HOST ?? 'https://chat.hongyuanchat.com';
const packageId = process.env.APK_PACKAGE_ID ?? 'com.hongyuanchat.privatechat';
const githubRawBase =
  process.env.GITHUB_RAW_BASE ??
  'https://raw.githubusercontent.com/guangchen380-wq/PrivateChat/main';
const cloudApkUrl =
  process.env.CLOUDAPK_URL ?? 'https://pwabuilder-cloudapk.azurewebsites.net/generateAppPackage';

async function readVersionTag() {
  try {
    const tag = execFileSync('git', ['describe', '--tags', '--abbrev=0'], {
      cwd: root,
      encoding: 'utf8',
    }).trim();
    return tag.replace(/^v/, '');
  } catch {
    return '1.0.0';
  }
}

async function resolveManifestUrls() {
  const liveManifest = `${host}/manifest.webmanifest`;
  const liveIcon = `${host}/icon-512.png`;
  try {
    const [m, i] = await Promise.all([
      fetch(liveManifest, { method: 'HEAD', signal: AbortSignal.timeout(15_000) }),
      fetch(liveIcon, { method: 'HEAD', signal: AbortSignal.timeout(15_000) }),
    ]);
    if (m.ok && i.ok) {
      console.log('使用线上 manifest 与图标。');
      return { webManifestUrl: liveManifest, iconUrl: liveIcon };
    }
  } catch {
    /* fall through */
  }

  const webManifestUrl = `${githubRawBase}/apps/web/public/pwabuilder-manifest.webmanifest`;
  const iconUrl = `${githubRawBase}/apps/web/public/icon-512.png`;
  console.warn('线上静态资源不可用，改用 GitHub Raw 作为打包输入（安装壳仍指向生产域名）。');
  const check = await fetch(webManifestUrl, { method: 'HEAD', signal: AbortSignal.timeout(20_000) });
  if (!check.ok) {
    console.error(
      `${webManifestUrl} 返回 ${check.status}。请先 git push 本仓库后再执行 pnpm generate:apk。`,
    );
    process.exit(1);
  }
  return { webManifestUrl, iconUrl };
}

async function main() {
  let manifest;
  try {
    manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  } catch {
    console.error('请先执行 pnpm prod:static 生成 infra/static/customer/manifest.webmanifest');
    process.exit(1);
  }

  const { webManifestUrl, iconUrl } = await resolveManifestUrls();
  const appVersion = await readVersionTag();
  const appVersionCode = Number(appVersion.split('.').join('')) || 100;

  const body = {
    appVersion,
    appVersionCode,
    backgroundColor: manifest.background_color ?? '#ffffff',
    display: manifest.display ?? 'standalone',
    fallbackType: 'customtabs',
    host,
    iconUrl,
    launcherName: manifest.short_name ?? 'PrivateChat',
    name: manifest.name ?? 'PrivateChat',
    navigationColor: manifest.theme_color ?? '#059669',
    orientation: 'default',
    packageId,
    signing: null,
    signingMode: 'none',
    splashScreenFadeOutDuration: 300,
    startUrl: manifest.start_url ?? '/',
    themeColor: manifest.theme_color ?? '#059669',
    webManifestUrl,
    pwaUrl: host,
  };

  console.log('正在请求 PWABuilder 生成安装包（约 1～3 分钟）…');
  const res = await fetch(cloudApkUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: '*/*' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(600_000),
  });

  if (!res.ok) {
    const text = await res.text();
    console.error(`CloudAPK 失败 HTTP ${res.status}:\n${text.slice(0, 2500)}`);
    process.exit(1);
  }

  const zipPath = resolve(outDir, '_pwabuilder-package.zip');
  await mkdir(outDir, { recursive: true });
  await pipeline(Readable.fromWeb(res.body), createWriteStream(zipPath));

  const extractDir = resolve(outDir, '_apk_extract');
  await rm(extractDir, { recursive: true, force: true });
  await mkdir(extractDir, { recursive: true });

  if (process.platform === 'win32') {
    execFileSync('tar', ['-xf', zipPath, '-C', extractDir], { stdio: 'inherit' });
  } else {
    execFileSync('unzip', ['-o', zipPath, '-d', extractDir], { stdio: 'inherit' });
  }

  const apk = await findApk(extractDir);
  if (!apk) {
    console.error('ZIP 中未找到 .apk，请检查', zipPath);
    process.exit(1);
  }

  await pipeline(createReadStream(apk), createWriteStream(outApk));
  await rm(extractDir, { recursive: true, force: true });
  await rm(zipPath, { force: true });

  const { size } = await stat(outApk);
  console.log(`已写入 ${outApk}（${Math.round(size / 1024)} KiB）`);
}

async function findApk(dir) {
  async function walk(current) {
    const entries = await readdir(current, { withFileTypes: true });
    for (const e of entries) {
      const full = resolve(current, e.name);
      if (e.isDirectory()) {
        const hit = await walk(full);
        if (hit) return hit;
      } else if (e.name.toLowerCase().endsWith('.apk')) {
        return full;
      }
    }
    return null;
  }
  return walk(dir);
}

await main();