import { isAndroidUserAgent, isIosUserAgent } from '@privatechat/shared';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { probeApkAvailable } from '../lib/apk-availability.js';

const APK_PATH = '/downloads/privatechat-customer.apk';
const APK_NAME = 'privatechat-customer.apk';

export function SettingsAppInstall() {
  const [apkReady, setApkReady] = useState(false);
  const [apkChecked, setApkChecked] = useState(false);
  const android = isAndroidUserAgent();
  const ios = isIosUserAgent();

  useEffect(() => {
    if (!android) return;
    const ac = new AbortController();
    void probeApkAvailable(APK_PATH, ac.signal).then((ready) => {
      setApkReady(ready);
      setApkChecked(true);
    });
    return () => ac.abort();
  }, [android]);

  return (
    <section className="flex flex-col gap-3 rounded-lg border border-emerald-100 bg-emerald-50/80 p-4">
      <h2 className="text-sm font-medium text-slate-900">安装到手机</h2>

      {android ? (
        <>
          <p className="text-sm leading-relaxed text-slate-700">
            <strong>安卓</strong>：可下载官方安装包，安装后桌面会有应用图标（适合 OPPO、夸克等无法「添加桌面」的情况）。
          </p>
          {apkReady ? (
            <a
              href={APK_PATH}
              download={APK_NAME}
              className="inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-emerald-600 px-4 text-sm font-medium text-white"
            >
              下载安卓安装包（APK）
            </a>
          ) : (
            <p className="text-sm text-amber-900">
              {apkChecked ? '安装包尚未发布，请稍后再试或查看' : '正在检查安装包…'}
              {apkChecked ? (
                <Link to="/download" className="mx-1 underline">
                  下载页说明
                </Link>
              ) : null}
            </p>
          )}
          <p className="text-xs text-slate-600">
            也可尝试浏览器菜单里的「安装应用」或「添加到主屏幕」。
            <Link to="/install-help" className="ml-1 text-emerald-700 underline">
              查看各浏览器步骤
            </Link>
          </p>
        </>
      ) : ios ? (
        <>
          <p className="text-sm leading-relaxed text-slate-700">
            <strong>iPhone / iPad</strong>：无法用 APK，请用 <strong>Safari</strong> 打开本站，点「分享」→「添加到主屏幕」。
          </p>
          <Link
            to="/install-help"
            className="inline-flex min-h-11 w-full items-center justify-center rounded-lg border border-emerald-600 bg-white px-4 text-sm font-medium text-emerald-700"
          >
            查看添加到主屏幕步骤
          </Link>
        </>
      ) : (
        <p className="text-sm text-slate-700">
          手机用户请打开
          <Link to="/install-help" className="mx-1 text-emerald-700 underline">
            安装说明
          </Link>
          ；安卓可
          <Link to="/download" className="mx-1 text-emerald-700 underline">
            下载 APK
          </Link>
          ，苹果请用 Safari 添加到主屏幕。
        </p>
      )}
    </section>
  );
}