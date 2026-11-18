import { customerLoginRequestSchema, normalizeLoginCode } from '@privatechat/shared';
import { Button } from '@privatechat/ui';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { ApiError } from '../lib/api.js';
import { useAuth } from '../providers/AuthProvider.js';

export function LoginPage() {
  const auth = useAuth();
  const navigate = useNavigate();
  const [loginCode, setLoginCode] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const body = {
      loginCode: normalizeLoginCode(loginCode),
      password,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    };
    const parsed = customerLoginRequestSchema.safeParse(body);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? '请检查输入');
      return;
    }
    setSubmitting(true);
    try {
      const res = await auth.login(parsed.data);
      await auth.refresh();
      void navigate(res.mustChangePassword ? '/settings/password' : '/chat', { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '登录失败');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 px-6 py-10">
      <header>
        <h1 className="text-2xl font-semibold text-slate-900">登录</h1>
        <p className="mt-2 text-sm text-slate-600">
          使用注册时获得的登录编号和密码。若运营者提供了密码恢复链接，请直接打开该链接设置新密码。
        </p>
      </header>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          void onSubmit(e);
        }}
      >
        <label className="flex flex-col gap-1 text-sm text-slate-700">
          登录编号
          <input
            className="min-h-11 rounded-lg border border-slate-300 px-3 text-base"
            value={loginCode}
            onChange={(e) => setLoginCode(e.target.value)}
            autoComplete="username"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm text-slate-700">
          密码
          <input
            type="password"
            className="min-h-11 rounded-lg border border-slate-300 px-3 text-base"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
          />
        </label>
        {error ? <p className="text-sm text-red-600">{error}</p> : null}
        <Button type="submit" disabled={submitting}>
          {submitting ? '登录中…' : '登录'}
        </Button>
      </form>
      <p className="text-center text-sm text-slate-600">
        还没有账号？{' '}
        <Link to="/register" className="text-emerald-700 underline">
          注册
        </Link>
      </p>
    </main>
  );
}
