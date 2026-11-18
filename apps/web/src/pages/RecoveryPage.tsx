import { recoveryCompleteRequestSchema } from '@privatechat/shared';
import { Button } from '@privatechat/ui';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { ApiError } from '../lib/api.js';
import { useAuth } from '../providers/AuthProvider.js';

export function RecoveryPage() {
  const auth = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const hashToken =
    typeof window !== 'undefined' ? window.location.hash.replace(/^#/, '').trim() : '';
  const token = hashToken || params.get('token') || '';
  const [valid, setValid] = useState<boolean | null>(token ? null : false);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!token) return;
    void auth
      .verifyRecovery(token)
      .then(() => setValid(true))
      .catch(() => setValid(false));
  }, [auth, token]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const body = {
      token,
      newPassword: password,
      newPasswordConfirm: confirm,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    };
    const parsed = recoveryCompleteRequestSchema.safeParse(body);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? '请检查密码');
      return;
    }
    setSubmitting(true);
    try {
      await auth.completeRecovery(parsed.data);
      await auth.refresh();
      void navigate('/chat', { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '设置密码失败');
    } finally {
      setSubmitting(false);
    }
  };

  if (valid === null) {
    return (
      <main className="flex min-h-dvh items-center justify-center text-slate-600">验证链接…</main>
    );
  }

  if (!valid) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 px-6 text-center">
        <h1 className="text-xl font-semibold">链接无效或已过期</h1>
        <p className="text-slate-600">请联系运营者重新获取恢复链接。</p>
        <Link to="/login" className="text-emerald-700 underline">
          返回登录
        </Link>
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-6 px-6 py-10">
      <h1 className="text-2xl font-semibold">设置新密码</h1>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          void submit(e);
        }}
      >
        <label className="flex flex-col gap-1 text-sm">
          新密码
          <input
            type="password"
            className="min-h-11 rounded-lg border border-slate-300 px-3"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          确认新密码
          <input
            type="password"
            className="min-h-11 rounded-lg border border-slate-300 px-3"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
          />
        </label>
        {error ? <p className="text-sm text-red-600">{error}</p> : null}
        <Button type="submit" disabled={submitting}>
          保存并登录
        </Button>
      </form>
    </main>
  );
}
