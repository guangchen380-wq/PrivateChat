import {
  getAndroidInstallGuide,
  isAndroidUserAgent,
  isIosUserAgent,
  listAndroidInstallGuides,
} from '@privatechat/shared';
import { Link } from 'react-router';
import { BrowserHint } from '../components/BrowserHint.js';

export function InstallHelpPage() {
  const current = isAndroidUserAgent() ? getAndroidInstallGuide() : null;
  const all = listAndroidInstallGuides();

  return (
    <div className="min-h-dvh bg-white">
      <BrowserHint />
      <main className="mx-auto max-w-xl px-4 py-8">
        <h1 className="text-2xl font-semibold text-slate-900">手机安装说明</h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          无需应用商店账号。把聊天页添加到桌面后，从图标打开即可（登录一次后通常会保持登录）。
          <strong> 不装 Chrome 也可以</strong>，用自带浏览器或 Firefox 按下面步骤操作。
        </p>

        {isAndroidUserAgent() ? (
          <section className="mt-4 rounded-lg border-2 border-slate-800 bg-slate-900 p-4 text-sm text-white">
            <p className="font-medium">OPPO / 夸克 / 自带浏览器无法添加桌面？</p>
            <p className="mt-2 text-slate-200">
              可安装官方安卓安装包（不经商店审核，从本站下载），桌面会出现应用图标。
            </p>
            <Link
              to="/download"
              className="mt-3 inline-flex min-h-10 items-center rounded-lg bg-emerald-500 px-4 font-medium text-white"
            >
              前往下载安卓客户端
            </Link>
          </section>
        ) : null}

        {isIosUserAgent() ? (
          <section className="mt-6 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
            <p className="font-medium">iPhone / iPad</p>
            <p className="mt-2">必须用 Safari 打开本站 → 分享 →「添加到主屏幕」。</p>
          </section>
        ) : null}

        {current ? (
          <section className="mt-6 rounded-lg border-2 border-emerald-500 bg-emerald-50 p-4">
            <p className="text-sm font-semibold text-emerald-900">当前浏览器：{current.browserLabel}</p>
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-emerald-950">
              {current.steps.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ol>
            <p className="mt-2 text-xs text-emerald-900">{current.fallback}</p>
          </section>
        ) : null}

        <h2 className="mt-8 text-lg font-medium text-slate-900">各浏览器参考步骤</h2>
        <p className="mt-1 text-xs text-slate-500">
          菜单名称因系统版本会略有不同，核心是找「主屏幕 / 桌面 / 安装应用」而不是仅「书签」。
        </p>
        <ul className="mt-4 space-y-4">
          {all.map((g) => (
            <li
              key={g.kind}
              className={`rounded-lg border p-4 text-sm ${
                current?.kind === g.kind ? 'border-emerald-300 bg-emerald-50/50' : 'border-slate-200'
              }`}
            >
              <p className="font-medium text-slate-900">{g.browserLabel}</p>
              <ol className="mt-2 list-decimal space-y-1 pl-5 text-slate-700">
                {g.steps.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ol>
              <p className="mt-2 text-xs text-slate-500">{g.fallback}</p>
            </li>
          ))}
        </ul>

        <section className="mt-8 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
          <p className="font-medium text-slate-900">没有 Chrome 时推荐</p>
          <p className="mt-1">
            应用商店搜索并安装 <strong>Firefox 火狐</strong>（免费），用 Firefox 打开聊天链接，再按 Firefox
            步骤「安装」或「添加到主屏幕」。效果通常优于仅「加入书签」。
          </p>
        </section>

        <div className="mt-8 flex flex-wrap gap-3">
          <Link
            to="/login"
            className="inline-flex min-h-11 items-center rounded-lg bg-emerald-600 px-4 text-white"
          >
            去登录
          </Link>
          <Link to="/" className="inline-flex min-h-11 items-center px-4 text-emerald-700 underline">
            返回首页
          </Link>
        </div>
      </main>
    </div>
  );
}