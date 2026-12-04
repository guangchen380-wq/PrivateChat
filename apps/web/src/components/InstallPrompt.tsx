import { isAndroidUserAgent, isIosUserAgent, isStandaloneDisplay } from '@privatechat/shared';
import { useEffect, useState } from 'react';
import { Button } from '@privatechat/ui';
import { loadPrefs, savePrefs } from '../lib/prefs.js';
import { AndroidInstallGuideAside } from './AndroidInstallGuide.js';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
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

  if (isIosUserAgent()) {
    return (
      <AndroidInstallGuideAside
        productName="到主屏幕"
        onDismiss={() => savePrefs({ installDismissed: true })}
        compact
      />
    );
  }

  if (!deferred) {
    if (isAndroidUserAgent()) {
      return (
        <AndroidInstallGuideAside
          productName="到主屏幕"
          onDismiss={() => savePrefs({ installDismissed: true })}
        />
      );
    }
    return null;
  }

  return (
    <aside className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-100 bg-emerald-50 px-4 py-3">
      <p className="text-sm text-emerald-900">安装到主屏幕，消息更及时。</p>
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