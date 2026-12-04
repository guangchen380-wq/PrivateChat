import { useEffect, useState } from 'react';
import { Button } from '@privatechat/ui';
import { loadPrefs, savePrefs } from '../lib/prefs.js';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

function isIos(): boolean {
  return /iPad|iPhone|iPod/.test(navigator.userAgent);
}

function isAndroid(): boolean {
  return /Android/i.test(navigator.userAgent);
}

function isStandalone(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function AndroidManualInstallAside() {
  return (
    <aside className="border-b border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
      <p className="font-medium">把运营后台安装到主屏幕</p>
      <ol className="mt-2 list-decimal space-y-1.5 pl-5">
        <li>
          请用 <strong>Google Chrome</strong> 打开 admin.hongyuanchat.com（自带/夸克浏览器常只有「加入书签」）。
        </li>
        <li>
          登录后点 Chrome 右上角 <strong>⋮</strong> →「<strong>安装应用</strong>」或「
          <strong>添加到主屏幕</strong>」。
        </li>
        <li>从桌面图标打开；与客户聊天站是另一个图标，需分别安装。</li>
      </ol>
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

  if (isStandalone() || prefs.installDismissed) return null;

  if (isIos()) {
    return (
      <aside className="border-b border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
        <p className="font-medium">添加到主屏幕</p>
        <p className="mt-1">在 Safari 中点分享 →「添加到主屏幕」。</p>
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

  if (!deferred) {
    if (isAndroid()) return <AndroidManualInstallAside />;
    return null;
  }

  return (
    <aside className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3">
      <p className="text-sm text-slate-800">安装运营后台到主屏幕，便于手机接待。</p>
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