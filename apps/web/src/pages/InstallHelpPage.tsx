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
            <p className="font-medium">iPhone / iPad（客户聊天站 chat）</p>
            <p className="mt-2">必须用 Safari 打开本站 → 分享 →「添加到主屏幕」。</p>
          </section>
        ) : null}

        <section
          id="ios-admin"
          className="mt-6 rounded-lg border border-slate-300 bg-slate-50 p-4 text-sm text-slate-800"
        >
          <p className="font-medium">iPhone / iPad（运营后台 admin）</p>
          <ol className="mt-2 list-decimal space-y-1.5 pl-5 leading-relaxed">
            <li>
              用 <strong>Safari</strong> 打开 <strong>https://admin.hongyuanchat.com</strong>（不要用 Chrome、微信）。
            </li>
            <li>等到出现登录页或收件箱（能正常操作）再点分享。</li>
            <li>分享 →「添加到主屏幕」→ 添加。</li>
            <li>
              若从图标打开出现「0 KB / 打开方式」：删掉主屏幕图标，在 Safari 重新打开上述网址；仍异常请联系运维在服务器执行{' '}
              <code className="text-xs">pnpm prod:static</code> 后重试。
            </li>
          </ol>
        </section>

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

        <section className="mt-6 rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-700">
          <p className="font-medium text-slate-900">Chrome「安装」和「创建快捷方式」区别</p>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>
              <strong>安装</strong>：独立应用窗口（一般无地址栏），较易保持登录；若点了只显示「安装中」却没有图标，请删掉旧快捷方式后到
              <Link to="/download" className="mx-1 text-emerald-700 underline">
                下载页
              </Link>
              用 APK，或更新本站后重试。
            </li>
            <li>
              <strong>创建快捷方式</strong>：仍在 Chrome 里打开，关掉浏览器就收不到新消息；请进入
              <strong> 打开聊天 </strong>页面再聊，提示音需在聊天页且已点「开启提示音」。
            </li>
          </ul>
        </section>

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