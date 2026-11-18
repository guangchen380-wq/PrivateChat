import { Button } from '@privatechat/ui';
import { useState } from 'react';
import {
  getNotificationPermission,
  isNotificationSupported,
  requestNotificationPermission,
} from '../lib/browser-notify.js';
import { loadPrefs, savePrefs } from '../lib/prefs.js';

export function NotifyPrompt() {
  const [hidden, setHidden] = useState(() => {
    const prefs = loadPrefs();
    return (
      prefs.notifyPromptSeen ||
      prefs.notifyEnabled ||
      !isNotificationSupported() ||
      getNotificationPermission() === 'granted'
    );
  });

  if (hidden) return null;

  return (
    <aside className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3">
      <p className="text-sm text-slate-700">
        页面在后台时，可用系统通知提醒你收到服务号新消息（需你确认权限）。
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          className="text-sm text-slate-500 underline"
          onClick={() => {
            savePrefs({ notifyPromptSeen: true });
            setHidden(true);
          }}
        >
          暂不
        </button>
        <Button
          type="button"
          className="min-h-9 px-3 text-sm"
          onClick={() => {
            void requestNotificationPermission().then((perm) => {
              savePrefs({
                notifyEnabled: perm === 'granted',
                notifyPromptSeen: true,
              });
              setHidden(true);
            });
          }}
        >
          开启系统通知
        </Button>
      </div>
    </aside>
  );
}
