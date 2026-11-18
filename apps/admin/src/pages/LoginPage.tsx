import { adminLoginRequestSchema } from '@privatechat/shared';
import { Button } from '@privatechat/ui';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { ApiError } from '../lib/api.js';
import { useAdminAuth } from '../providers/AdminAuthProvider.js';

export function LoginPage() {
  const auth = useAdminAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const parsed = adminLoginRequestSchema.safeParse({ username, password });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? '请检查输入');
      return;
    }
    setSubmitting(true);
    try {
      const res = await auth.login(parsed.data);
      void navigate(res.next === 'mfa_setup' ? '/mfa-setup' : '/mfa', { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '登录失败');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 px-6 py-10">
      <h1 className="text-2xl font-semibold">运营后台登录</h1>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          void onSubmit(e);
        }}
      >
        <label className="flex flex-col gap-1 text-sm">
          用户名
          <input
            className="min-h-11 rounded-lg border border-slate-300 px-3"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoComplete="username"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          密码
          <input
            type="password"
            className="min-h-11 rounded-lg border border-slate-300 px-3"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
          />
        </label>
        {error ? <p className="text-sm text-red-600">{error}</p> : null}
        <Button type="submit" disabled={submitting}>
          继续
        </Button>
      </form>
    </main>
  );
}
