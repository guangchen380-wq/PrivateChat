import { useEffect } from 'react';
import { Link, useNavigate } from 'react-router';
import { BrowserHint } from '../components/BrowserHint.js';
import { InstallPrompt } from '../components/InstallPrompt.js';
import { useAuth } from '../providers/AuthProvider.js';

export function LandingPage() {
  const { profile, loading } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (!loading && profile) navigate('/chat', { replace: true });
  }, [loading, profile, navigate]);

  if (!loading && profile) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-xl items-center justify-center px-6 text-sm text-slate-500">
        正在进入聊天…
      </main>
    );
  }

  return (
    <>
      <BrowserHint />
      <InstallPrompt />
      <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-6 px-6 py-12">
        <h1 className="text-3xl font-semibold text-slate-900">PrivateChat</h1>
        <p className="text-base leading-relaxed text-slate-600">一对一私密咨询服务。</p>
        <div className="flex flex-col gap-1 text-sm">
          <Link to="/download" className="text-emerald-700 underline">
            安卓下载安装包（OPPO 等无法添加桌面时）
          </Link>
          <Link to="/install-help" className="text-emerald-700 underline">
            浏览器添加到桌面说明
          </Link>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link
            to="/register"
            className="inline-flex min-h-11 items-center rounded-lg bg-emerald-600 px-5 text-base font-medium text-white hover:bg-emerald-700"
          >
            注册
          </Link>
          <Link
            to="/login"
            className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 px-5 text-base font-medium text-slate-800 hover:bg-slate-50"
          >
            登录
          </Link>
        </div>
      </main>
    </>
  );
}
