import { isInAppBrowser, isIosNonSafari } from '../lib/browser-hint.js';
import { savePrefs } from '../lib/prefs.js';

export function BrowserHint() {
  if (!isInAppBrowser() && !isIosNonSafari()) return null;

  const message = isInAppBrowser()
    ? '当前为微信或内置浏览器，请点右上角用系统浏览器（推荐 Chrome）打开，以安装到主屏幕。'
    : '请使用 Safari 打开本页，再通过「分享 → 添加到主屏幕」安装。';

  return (
    <aside className="border-b border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">
      <p>{message}</p>
      <button
        type="button"
        className="mt-2 text-amber-900 underline"
        onClick={() => savePrefs({ installDismissed: true })}
      >
        知道了
      </button>
    </aside>
  );
}