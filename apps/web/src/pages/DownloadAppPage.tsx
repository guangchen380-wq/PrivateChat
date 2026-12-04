import { getAndroidInstallGuide, isAndroidUserAgent } from '@privatechat/shared';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { BrowserHint } from '../components/BrowserHint.js';
import { probeApkAvailable } from '../lib/apk-availability.js';

const APK_PATH = '/downloads/privatechat-customer.apk';
const APK_NAME = 'privatechat-customer.apk';

export function DownloadAppPage() {
  const [apkReady, setApkReady] = useState(false);
  const [apkChecked, setApkChecked] = useState(false);
  const androidGuide = getAndroidInstallGuide();

  useEffect(() => {
    const ac = new AbortController();
    const timeout = window.setTimeout(() => {
      setApkChecked(true);
    }, 12_000);

    void probeApkAvailable(APK_PATH, ac.signal).then((ready) => {
      setApkReady(ready);
      setApkChecked(true);
      window.clearTimeout(timeout);
    });

    return () => {
      ac.abort();
      window.clearTimeout(timeout);
    };
  }, []);

  const android = isAndroidUserAgent();

  return (
    <div className="min-h-dvh bg-white text-slate-900">
      <BrowserHint />
      <main className="mx-auto max-w-xl px-4 py-8">
        <h1 className="text-2xl font-semibold">下载安卓客户端</h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          若 OPPO、夸克、自带浏览器<strong>无法添加到桌面</strong>，可安装本官方安装包（
          <strong>不经应用商店审核</strong>，由泓远聊天站直接提供）。安装后桌面会出现应用图标。
        </p>

        {apkReady ? (
          <section className="mt-6 rounded-lg border border-emerald-200 bg-emerald-50 p-4">
            <p className="text-sm font-medium text-emerald-900">安装包已就绪</p>
            <a
              href={APK_PATH}
              download={APK_NAME}
              className="mt-3 inline-flex min-h-11 items-center rounded-lg bg-emerald-600 px-5 text-base font-medium text-white"
            >
              下载安卓安装包（APK）
            </a>
            <p className="mt-2 text-xs text-emerald-800">仅支持 Android 手机，请用系统浏览器下载。</p>
          </section>
        ) : (
          <section className="mt-6 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
            <p className="font-medium">
              {apkChecked ? '安装包尚未上传到服务器' : '正在检查安装包…'}
            </p>
            <p className="mt-2 leading-relaxed">
              {apkChecked ? (
                <>
                  运营方需将 PWABuilder 生成的 APK 放到服务器后再刷新本页。在此之前请使用
                  <Link to="/install-help" className="mx-1 font-medium underline">
                    浏览器安装说明
                  </Link>
                  （推荐 Firefox 或三星/Chrome 的「安装应用」）。
                </>
              ) : (
                <>请稍候；下方步骤可先阅读。</>
              )}
            </p>
            {!apkChecked ? null : (
              <ol className="mt-3 list-decimal space-y-1 pl-5 text-xs leading-relaxed">
                <li>
                  电脑打开{' '}
                  <a
                    href="https://www.pwabuilder.com/"
                    className="underline"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    PWABuilder
                  </a>
                  ，输入本站地址并打包 Android APK。
                </li>
                <li>
                  将文件命名为 <code className="text-amber-900">{APK_NAME}</code>，上传到服务器{' '}
                  <code className="text-amber-900">apps/web/public/downloads/</code> 后执行{' '}
                  <code className="text-amber-900">pnpm prod:static</code>。
                </li>
              </ol>
            )}
          </section>
        )}

        {android ? (
          <section className="mt-8 space-y-3 text-sm text-slate-700">
            <p className="font-medium text-slate-900">OPPO / ColorOS 安装步骤</p>
            <ol className="list-decimal space-y-2 pl-5">
              <li>用本机浏览器（勿用微信内打开）下载 APK。</li>
              <li>打开「文件管理」→「下载」，点击安装包。</li>
              <li>
                若提示无法安装：进入「设置」→「密码与安全」→「系统安全」→「安装外部来源应用」，对「文件管理」或浏览器
                <strong>允许</strong>。
              </li>
              <li>出现安全提示时选择「继续安装」（官方渠道）。</li>
              <li>安装完成后从桌面图标打开，登录一次即可。</li>
            </ol>
            <p className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
              当前识别为「{androidGuide.browserLabel}」。若只有「创建快捷方式」、打开仍有地址栏，属于书签而非完整应用，请优先使用本页
              APK 或 Firefox。
            </p>
          </section>
        ) : (
          <section className="mt-8 text-sm text-slate-700">
            <p className="font-medium text-slate-900">Chrome「安装」失败时</p>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              <li>确保用 HTTPS 打开本站，不要用微信内置浏览器。</li>
              <li>若菜单里只有「创建快捷方式」，请改用 Firefox 安装，或等 APK 上传后从本页下载。</li>
              <li>
                详见
                <Link to="/install-help" className="mx-1 underline">
                  安装帮助
                </Link>
                。
              </li>
            </ul>
          </section>
        )}

        <section className="mt-8 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
          <p className="font-medium text-slate-800">说明</p>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>与网页版相同账号，无需重新注册。</li>
            <li>iPhone 请使用 Safari「添加到主屏幕」，无法通过此 APK 安装。</li>
            <li>仅安装你方提供的链接下载的包，勿安装来历不明的同名应用。</li>
          </ul>
        </section>

        <div className="mt-8 flex flex-wrap gap-3 text-sm">
          <Link to="/install-help" className="text-emerald-700 underline">
            浏览器安装方式
          </Link>
          <Link to="/login" className="text-emerald-700 underline">
            去登录
          </Link>
          <Link to="/" className="text-emerald-700 underline">
            返回首页
          </Link>
        </div>
      </main>
    </div>
  );
}