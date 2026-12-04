import { customerUpdateMeRequestSchema } from '@privatechat/shared';
import { Button } from '@privatechat/ui';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { ApiError } from '../lib/api.js';
import {
  getNotificationPermission,
  isNotificationSupported,
  notificationStatusLabel,
  requestNotificationPermission,
} from '../lib/browser-notify.js';
import { loadPrefs, savePrefs } from '../lib/prefs.js';
import { useAuth } from '../providers/AuthProvider.js';

export function SettingsPage() {
  const auth = useAuth();
  const navigate = useNavigate();
  const [nickname, setNickname] = useState(auth.profile?.nickname ?? '');
  const [sessions, setSessions] = useState<Awaited<ReturnType<typeof auth.sessions>>>([]);
  const [error, setError] = useState<string | null>(null);
  const [sound, setSound] = useState(loadPrefs().soundEnabled);
  const [notify, setNotify] = useState(loadPrefs().notifyEnabled);
  const [notifyPerm, setNotifyPerm] = useState(getNotificationPermission());

  useEffect(() => {
    void auth
      .sessions()
      .then(setSessions)
      .catch(() => setSessions([]));
  }, [auth]);

  const saveNickname = async () => {
    setError(null);
    const parsed = customerUpdateMeRequestSchema.safeParse({ nickname });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? '昵称无效');
      return;
    }
    try {
      await auth.updateMe(parsed.data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '保存失败');
    }
  };

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-6 px-6 py-8">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">设置</h1>
        <Link to="/chat" className="text-sm text-emerald-700">
          返回聊天
        </Link>
      </header>
      <p className="text-sm text-slate-600">
        <Link to="/install-help" className="text-emerald-700 underline">
          如何把聊天安装到手机桌面（无需 Chrome）
        </Link>
      </p>
      <section className="flex flex-col gap-2">
        <p className="text-xs text-slate-500">登录编号</p>
        <p className="font-mono text-base">{auth.profile?.loginCode}</p>
      </section>
      <section className="flex flex-col gap-2">
        <label className="text-sm text-slate-700">昵称</label>
        <input
          className="min-h-11 rounded-lg border border-slate-300 px-3"
          value={nickname}
          onChange={(e) => setNickname(e.target.value)}
        />
        {error ? <p className="text-sm text-red-600">{error}</p> : null}
        <Button type="button" onClick={() => void saveNickname()}>
          保存昵称
        </Button>
      </section>
      <section>
        <label className="flex items-center gap-2 text-sm text-slate-800">
          <input
            type="checkbox"
            checked={sound}
            onChange={(e) => {
              setSound(e.target.checked);
              savePrefs({ soundEnabled: e.target.checked });
            }}
          />
          新消息提示音
        </label>
      </section>
      <section className="flex flex-col gap-2 rounded-lg border border-slate-200 p-3">
        <h2 className="text-sm font-medium text-slate-800">系统通知</h2>
        <p className="text-sm text-slate-600">{notificationStatusLabel(notifyPerm)}</p>
        {isNotificationSupported() ? (
          <>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={notify && notifyPerm === 'granted'}
                disabled={notifyPerm !== 'granted'}
                onChange={(e) => {
                  const on = e.target.checked;
                  savePrefs({ notifyEnabled: on, notifyPromptSeen: true });
                  setNotify(on);
                }}
              />
              页面在后台时使用系统通知
            </label>
            {notifyPerm !== 'granted' ? (
              <Button
                type="button"
                className="w-fit"
                onClick={() => {
                  void requestNotificationPermission().then((perm) => {
                    setNotifyPerm(perm);
                    if (perm === 'granted') {
                      savePrefs({ notifyEnabled: true, notifyPromptSeen: true });
                      setNotify(true);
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
      <section className="flex flex-col gap-2">
        <Link to="/settings/password" className="text-emerald-700 underline">
          修改密码
        </Link>
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-medium text-slate-800">登录设备</h2>
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
          {sessions.map((s) => (
            <li key={s.id} className="flex items-center justify-between px-3 py-2 text-sm">
              <span>
                {s.deviceType}
                {s.current ? '（本机）' : ''}
              </span>
              {!s.current ? (
                <button
                  type="button"
                  className="text-red-600"
                  onClick={() =>
                    void auth.revokeSession(s.id).then(() => auth.sessions().then(setSessions))
                  }
                >
                  退出
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      </section>
      <Button
        type="button"
        variant="secondary"
        onClick={() => void auth.logout().then(() => navigate('/login', { replace: true }))}
      >
        退出登录
      </Button>
    </main>
  );
}
