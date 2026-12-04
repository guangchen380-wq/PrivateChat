import {
  getAndroidInstallGuide,
  isIosUserAgent,
  isStandaloneDisplay,
} from '@privatechat/shared';
import { Link } from 'react-router';
import { savePrefs } from '../lib/prefs.js';

export function AndroidInstallGuideAside(props: {
  onDismiss?: () => void;
  productName?: string;
  compact?: boolean;
}) {
  const guide = getAndroidInstallGuide();

  if (isStandaloneDisplay()) return null;

  if (isIosUserAgent()) {
    return (
      <aside className="border-b border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
        <p className="font-medium">添加到主屏幕</p>
        <p className="mt-1">在 Safari 中点分享 →「添加到主屏幕」。</p>
        {props.onDismiss ? (
          <button type="button" className="mt-2 text-amber-800 underline" onClick={props.onDismiss}>
            知道了
          </button>
        ) : null}
      </aside>
    );
  }

  return (
    <aside className="border-b border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
      <p className="font-medium">
        安装{props.productName ?? '到主屏幕'}（已识别：{guide.browserLabel}）
      </p>
      <ol className="mt-2 list-decimal space-y-1.5 pl-5">
        {guide.steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
      <p className="mt-2 text-xs leading-relaxed text-amber-950">{guide.fallback}</p>
      {!props.compact ? (
        <Link to="/install-help" className="mt-2 inline-block text-amber-900 underline">
          其他品牌手机 / 浏览器图文说明
        </Link>
      ) : null}
      {props.onDismiss ? (
        <button type="button" className="mt-2 block text-amber-800 underline" onClick={props.onDismiss}>
          知道了
        </button>
      ) : null}
    </aside>
  );
}

export function InstallPromptDismissButton() {
  return (
    <button
      type="button"
      className="mt-2 text-amber-800 underline"
      onClick={() => savePrefs({ installDismissed: true })}
    >
      知道了
    </button>
  );
}