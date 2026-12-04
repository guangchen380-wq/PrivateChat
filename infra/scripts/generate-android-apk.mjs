#!/usr/bin/env node
/**
 * 通过 PWABuilder CloudAPK 生成**已签名**测试 APK → apps/web/public/downloads/privatechat-customer.apk
 * 并部署 assetlinks.json（免地址栏 TWA）。未签名 APK 在真机上会提示「应用未安装/无效」。
 */
import { readFile, mkdir, readdir, rm, stat, copyFile } from 'node:fs/promises';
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
const wellKnownDir = resolve(root, 'apps/web/public/.well-known');
const assetLinksOut = resolve(wellKnownDir, 'assetlinks.json');
const keystoreDir = resolve(root, 'infra/apk-signing');
const keystorePath = resolve(keystoreDir, 'privatechat.keystore');
const host = process.env.PWA_HOST ?? 'https://chat.hongyuanchat.com';
const packageId = process.env.APK_PACKAGE_ID ?? 'com.hongyuanchat.privatechat';
const githubRawBase =
  process.env.GITHUB_RAW_BASE ??
  'https://raw.githubusercontent.com/guangchen380-wq/PrivateChat/main';
const cloudApkUrl =
  process.env.CLOUDAPK_URL ?? 'https://pwabuilder-cloudapk.azurewebsites.net/generateAppPackage';
const signingAlias = process.env.APK_SIGNING_ALIAS ?? 'privatechat';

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

async function buildSigningOptions() {
  const storePassword = process.env.APK_SIGNING_PASSWORD ?? null;
  const keyPassword = process.env.APK_KEY_PASSWORD ?? storePassword;

  try {
    await stat(keystorePath);
    if (!storePassword || !keyPassword) {
      console.error(
        '已存在 infra/apk-signing/privatechat.keystore，请设置环境变量 APK_SIGNING_PASSWORD（及可选 APK_KEY_PASSWORD）后重试。',
      );
      process.exit(1);
    }
    const file = (await readFile(keystorePath)).toString('base64');
    console.log('使用已有 keystore 签名（覆盖安装需保持同一密钥）。');
    return {
      signingMode: 'mine',
      signing: {
        file,
        alias: signingAlias,
        countryCode: 'CN',
        storePassword,
        keyPassword,
      },
    };
  } catch {
    if (!storePassword || !keyPassword) {
      console.error(
        '首次生成须设置签名密码（仅用于生成 keystore，请自行妥善记录）：\n' +
          '  Windows: $env:APK_SIGNING_PASSWORD="你的强密码"\n' +
          '  Linux:   export APK_SIGNING_PASSWORD="你的强密码"\n' +
          '然后执行 pnpm generate:apk',
      );
      process.exit(1);
    }
    console.log('将创建新的签名密钥（签名后请备份 infra/apk-signing/）。');
    return {
      signingMode: 'new',
      signing: {
        file: null,
        alias: signingAlias,
        fullName: 'PrivateChat',
        organization: 'Hongyuan',
        organizationalUnit: 'Mobile',
        countryCode: 'CN',
        storePassword,
        keyPassword,
      },
    };
  }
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
  const { signingMode, signing } = await buildSigningOptions();
  const appVersion = await readVersionTag();
  const appVersionCode = Number(appVersion.split('.').join('')) || 100;

  const body = {
    appVersion,
    appVersionCode,
    backgroundColor: manifest.background_color ?? '#ffffff',
    display: manifest.display ?? 'standalone',
    enableNotifications: false,
    includeSourceCode: false,
    fallbackType: 'customtabs',
    host,
    iconUrl,
    launcherName: manifest.short_name ?? 'PrivateChat',
    name: manifest.name ?? 'PrivateChat',
    navigationColor: manifest.theme_color ?? '#059669',
    orientation: 'default',
    packageId,
    signing,
    signingMode,
    splashScreenFadeOutDuration: 300,
    startUrl: manifest.start_url ?? '/',
    themeColor: manifest.theme_color ?? '#059669',
    webManifestUrl,
    pwaUrl: host,
  };

  console.log('正在请求 PWABuilder 生成已签名安装包（约 1～3 分钟）…');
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

  const apk = await findBestApk(extractDir);
  if (!apk) {
    console.error('ZIP 中未找到 .apk，请检查', zipPath);
    process.exit(1);
  }

  const assetLinks = await findFileNamed(extractDir, 'assetlinks.json');
  if (assetLinks) {
    await mkdir(wellKnownDir, { recursive: true });
    await copyFile(assetLinks, assetLinksOut);
    console.log('已更新 apps/web/public/.well-known/assetlinks.json');
  } else {
    console.warn('ZIP 中未找到 assetlinks.json，安装后可能显示浏览器地址栏。');
  }

  const keystoreInZip = await findFileNamed(extractDir, 'signing.keystore');
  if (keystoreInZip) {
    await mkdir(keystoreDir, { recursive: true });
    await copyFile(keystoreInZip, keystorePath);
    console.log('已备份 keystore 到 infra/apk-signing/privatechat.keystore（勿提交 Git）');
  }

  await pipeline(createReadStream(apk), createWriteStream(outApk));
  await rm(extractDir, { recursive: true, force: true });
  await rm(zipPath, { force: true });

  const buf = await readFile(outApk);
  if (buf[0] !== 0x50 || buf[1] !== 0x4b) {
    console.error('输出文件不是有效 ZIP/APK 格式，请检查 CloudAPK 响应。');
    process.exit(1);
  }

  console.log(`已写入 ${outApk}（${Math.round(buf.length / 1024)} KiB）`);
  console.log('请执行 pnpm prod:static 并在服务器同步，使 APK 与 assetlinks.json 上线。');
}

async function findFileNamed(dir, name) {
  async function walk(current) {
    const entries = await readdir(current, { withFileTypes: true });
    for (const e of entries) {
      const full = resolve(current, e.name);
      if (e.isDirectory()) {
        const hit = await walk(full);
        if (hit) return hit;
      } else if (e.name.toLowerCase() === name.toLowerCase()) {
        return full;
      }
    }
    return null;
  }
  return walk(dir);
}

async function findBestApk(dir) {
  const apks = [];
  async function walk(current) {
    const entries = await readdir(current, { withFileTypes: true });
    for (const e of entries) {
      const full = resolve(current, e.name);
      if (e.isDirectory()) await walk(full);
      else if (e.name.toLowerCase().endsWith('.apk')) {
        const { size } = await stat(full);
        apks.push({ full, size, signed: /signed/i.test(e.name) });
      }
    }
  }
  await walk(dir);
  if (apks.length === 0) return null;
  apks.sort((a, b) => {
    if (a.signed !== b.signed) return a.signed ? -1 : 1;
    return b.size - a.size;
  });
  return apks[0].full;
}

await main();