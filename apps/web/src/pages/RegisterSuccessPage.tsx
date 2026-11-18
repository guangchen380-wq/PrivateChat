import { Button } from '@privatechat/ui';
import { useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router';
import { loadPrefs, savePrefs } from '../lib/prefs.js';

export function RegisterSuccessPage() {
  const location = useLocation();
  const loginCode = (location.state as { loginCode?: string } | null)?.loginCode;
  const [acked, setAcked] = useState(loadPrefs().registerAcknowledged);
  const [copied, setCopied] = useState(false);

  if (!loginCode) return <Navigate to="/register" replace />;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(loginCode);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 px-6 py-10">
      <header>
        <h1 className="text-2xl font-semibold text-slate-900">请保存登录编号</h1>
        <p className="mt-2 text-sm text-slate-600">
          编号用于在其他设备登录，丢失后只能联系运营者重置密码或恢复链接。
        </p>
      </header>
      <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-5 text-center">
        <p className="font-mono text-xl font-semibold tracking-wide text-slate-900">{loginCode}</p>
        <Button type="button" variant="secondary" className="mt-4" onClick={() => void copy()}>
          {copied ? '已复制' : '复制编号'}
        </Button>
      </div>
      <label className="flex items-start gap-2 text-sm text-slate-700">
        <input
          type="checkbox"
          className="mt-1"
          checked={acked}
          onChange={(e) => {
            setAcked(e.target.checked);
            savePrefs({ registerAcknowledged: e.target.checked });
          }}
        />
        我已将登录编号保存在安全的地方
      </label>
      {acked ? (
        <Link to="/chat" className="w-full">
          <Button type="button" className="w-full">
            进入聊天
          </Button>
        </Link>
      ) : (
        <Button type="button" className="w-full" disabled>
          进入聊天
        </Button>
      )}
    </main>
  );
}
