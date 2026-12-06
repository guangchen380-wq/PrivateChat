import { Button } from '@privatechat/ui';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { apiGet, apiPut } from '../lib/api.js';
import {
  getNotificationPermission,
  isNotificationSupported,
  notificationStatusLabel,
  requestNotificationPermission,
} from '../lib/browser-notify.js';
import { loadPrefs, savePrefs } from '../lib/prefs.js';
import { useAdminAuth } from '../providers/AdminAuthProvider.js';

export function SettingsPage() {
  const auth = useAdminAuth();
  const [registrationOpen, setRegistrationOpen] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(() => loadPrefs().soundEnabled);
  const [notifyEnabled, setNotifyEnabled] = useState(() => loadPrefs().notifyEnabled);
  const [notifyPerm, setNotifyPerm] = useState(getNotificationPermission());

  useEffect(() => {
    void apiGet<{ open: boolean }>('/api/a/settings/registration').then((s) =>
      setRegistrationOpen(s.open),
    );
  }, []);

  const toggleRegistration = () => {
    void apiPut('/api/a/settings/registration', { open: !registrationOpen }).then(() =>
      setRegistrationOpen((v) => !v),
    );
  };

  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col gap-6 px-6 py-10">
      <Link to="/" className="text-sm text-slate-700 underline">
        返回收件箱
      </Link>
      <h1 className="text-2xl font-semibold">系统设置</h1>
      <section className="rounded border border-slate-200 p-4">
        <h2 className="font-medium">客户注册</h2>
        <p className="mt-1 text-sm text-slate-600">当前：{registrationOpen ? '开放' : '已关闭'}</p>
        <Button type="button" className="mt-3" onClick={toggleRegistration}>
          {registrationOpen ? '关闭注册' : '开放注册'}
        </Button>
      </section>
      <section className="rounded border border-slate-200 p-4">
        <h2 className="font-medium">新消息提示音</h2>
        <label className="mt-2 flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={soundEnabled}
            onChange={(e) => {
              const on = e.target.checked;
              savePrefs({ soundEnabled: on, soundPromptSeen: true });
              setSoundEnabled(on);
            }}
          />
          开启提示音
        </label>
      </section>
      <section className="rounded border border-slate-200 p-4">
        <h2 className="font-medium">系统通知与后台提醒</h2>
        <p className="mt-1 text-sm text-slate-600">{notificationStatusLabel(notifyPerm)}</p>
        <p className="mt-2 text-xs leading-relaxed text-slate-500">
          iPhone 请将 <strong>admin.hongyuanchat.com</strong> 用 Safari「添加到主屏幕」后，在本页申请通知权限并勾选下方选项。
          按 Home 退到桌面可测弹窗；从多任务划掉后需重新打开（完整锁屏推送尚未支持）。图标数字角标在 iOS 上可能不显示。
        </p>
        {isNotificationSupported() ? (
          <>
            <label className="mt-2 flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={notifyEnabled && notifyPerm === 'granted'}
                disabled={notifyPerm !== 'granted'}
                onChange={(e) => {
                  const on = e.target.checked;
                  savePrefs({ notifyEnabled: on, notifyPromptSeen: true });
                  setNotifyEnabled(on);
                }}
              />
              应用在后台时使用系统通知（含已开提示音时的响铃）
            </label>
            {notifyPerm !== 'granted' ? (
              <Button
                type="button"
                className="mt-3"
                onClick={() => {
                  void requestNotificationPermission().then((perm) => {
                    setNotifyPerm(perm);
                    if (perm === 'granted') {
                      savePrefs({ notifyEnabled: true, notifyPromptSeen: true });
                      setNotifyEnabled(true);
                    }
                  });
                }}
              >
                申请通知权限
              </Button>
            ) : null}
          </>
        ) : null}
      </section>
      <Button type="button" variant="secondary" onClick={() => void auth.logout()}>
        退出登录
      </Button>
    </main>
  );
}
