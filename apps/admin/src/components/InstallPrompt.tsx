import {
  getAndroidInstallGuide,
  isAndroidUserAgent,
  isIosUserAgent,
  isStandaloneDisplay,
} from '@privatechat/shared';
import { useEffect, useState } from 'react';
import { Button } from '@privatechat/ui';
import { loadPrefs, savePrefs } from '../lib/prefs.js';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

function ManualGuide() {
  if (isIosUserAgent()) {
    return (
      <aside className="border-b border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
        <p className="font-medium">添加到主屏幕</p>
        <p className="mt-1 leading-relaxed">
          必须用 <strong>Safari</strong> 打开<strong>收件箱已加载完成</strong>的页面 → 底部分享 →「添加到主屏幕」→ 名称确认后添加。
        </p>
        <p className="mt-2 text-xs text-amber-800">
          勿用 Chrome/微信。若打开图标显示「0 KB」：删图标 → 在 Safari 地址栏输入 admin.hongyuanchat.com 能正常登录后，再重新添加。
        </p>
        <button
          type="button"
          className="mt-2 text-amber-800 underline"
          onClick={() => savePrefs({ installDismissed: true })}
        >
          知道了
        </button>
      </aside>
    );
  }

  const guide = getAndroidInstallGuide();
  return (
    <aside className="border-b border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
      <p className="font-medium">安装运营后台（{guide.browserLabel}）</p>
      <ol className="mt-2 list-decimal space-y-1.5 pl-5">
        {guide.steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
      <p className="mt-2 text-xs">{guide.fallback}</p>
      <p className="mt-2 text-xs">
        客户聊天站安装说明见{' '}
        <a
          href="https://chat.hongyuanchat.com/install-help#ios-admin"
          className="underline"
          target="_blank"
          rel="noreferrer"
        >
          chat 站点帮助页
        </a>
        。
      </p>
      <button
        type="button"
        className="mt-2 text-amber-800 underline"
        onClick={() => savePrefs({ installDismissed: true })}
      >
        知道了
      </button>
    </aside>
  );
}

export function InstallPrompt() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const prefs = loadPrefs();

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  if (isStandaloneDisplay() || prefs.installDismissed) return null;

  if (!deferred && (isAndroidUserAgent() || isIosUserAgent())) {
    return <ManualGuide />;
  }

  if (!deferred) return null;

  return (
    <aside className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3">
      <p className="text-sm text-slate-800">安装运营后台到主屏幕。</p>
      <div className="flex gap-2">
        <Button
          type="button"
          variant="secondary"
          className="min-h-9 px-3 text-sm"
          onClick={() => savePrefs({ installDismissed: true })}
        >
          暂不
        </Button>
        <Button
          type="button"
          className="min-h-9 px-3 text-sm"
          onClick={() => {
            void (async () => {
              await deferred.prompt();
              savePrefs({ installDismissed: true });
              setDeferred(null);
            })();
          }}
        >
          安装
        </Button>
      </div>
    </aside>
  );
}