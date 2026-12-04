import { isAndroidUserAgent } from '@privatechat/shared';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { BrowserHint } from '../components/BrowserHint.js';

const APK_PATH = '/downloads/privatechat-customer.apk';
const APK_NAME = 'privatechat-customer.apk';

export function DownloadAppPage() {
  const [apkReady, setApkReady] = useState<boolean | null>(null);

  useEffect(() => {
    void fetch(APK_PATH, { method: 'HEAD' })
      .then((r) => setApkReady(r.ok))
      .catch(() => setApkReady(false));
  }, []);

  const android = isAndroidUserAgent();

  return (
    <div className="min-h-dvh bg-white">
      <BrowserHint />
      <main className="mx-auto max-w-xl px-4 py-8">
        <h1 className="text-2xl font-semibold text-slate-900">下载安卓客户端</h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          若 OPPO、夸克、自带浏览器<strong>无法添加到桌面</strong>，可安装本官方安装包（
          <strong>不经应用商店审核</strong>，由泓远聊天站直接提供）。安装后桌面会出现应用图标。
        </p>

        {apkReady === true ? (
          <section className="mt-6 rounded-lg border border-emerald-200 bg-emerald-50 p-4">
            <p className="text-sm font-medium text-emerald-900">安装包已就绪</p>
            <a
              href={APK_PATH}
              download={APK_NAME}
              className="mt-3 inline-flex min-h-11 items-center rounded-lg bg-emerald-600 px-5 text-base font-medium text-white"
            >
              下载安卓安装包（APK）
            </a>
            <p className="mt-2 text-xs text-emerald-800">约数 MB，仅支持 Android 手机。</p>
          </section>
        ) : apkReady === false ? (
          <section className="mt-6 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
            <p className="font-medium">安装包尚未发布</p>
            <p className="mt-1">
              运营方正在配置服务器上的 APK 文件。请稍后再试，或先查看
              <Link to="/install-help" className="mx-1 underline">
                浏览器安装说明
              </Link>
              （推荐 Firefox）。
            </p>
          </section>
        ) : (
          <p className="mt-6 text-sm text-slate-500">正在检查安装包…</p>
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
          </section>
        ) : null}

        <section className="mt-8 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
          <p className="font-medium text-slate-800">说明</p>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>与网页版相同账号，无需重新注册。</li>
            <li>iPhone 请使用 Safari「添加到主屏幕」，无法通过此 APK 安装。</li>
            <li>仅安装你方提供的链接下载的包，勿安装来历不明的同名应用。</li>
          </ul>
        </section>

        <div className="mt-8 flex flex-wrap gap-3">
          <Link to="/install-help" className="text-emerald-700 underline">
            浏览器安装方式
          </Link>
          <Link to="/login" className="text-emerald-700 underline">
            去登录
          </Link>
        </div>
      </main>
    </div>
  );
}