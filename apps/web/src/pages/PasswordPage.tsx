import { customerChangePasswordRequestSchema } from '@privatechat/shared';
import { Button } from '@privatechat/ui';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { ApiError } from '../lib/api.js';
import { useAuth } from '../providers/AuthProvider.js';

export function PasswordPage() {
  const auth = useAuth();
  const navigate = useNavigate();
  const mustChange = auth.profile?.mustChangePassword ?? false;
  const [currentPassword, setCurrent] = useState('');
  const [newPassword, setNew] = useState('');
  const [confirm, setConfirm] = useState('');
  const [revokeOthers, setRevokeOthers] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const body = {
      currentPassword: mustChange ? undefined : currentPassword,
      newPassword,
      newPasswordConfirm: confirm,
      revokeOtherSessions: revokeOthers,
    };
    const parsed = customerChangePasswordRequestSchema.safeParse(body);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? '请检查密码');
      return;
    }
    try {
      await auth.changePassword(parsed.data);
      void navigate('/chat', { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '修改失败');
    }
  };

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-6 px-6 py-10">
      <h1 className="text-2xl font-semibold">{mustChange ? '设置新密码' : '修改密码'}</h1>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          void submit(e);
        }}
      >
        {!mustChange ? (
          <label className="flex flex-col gap-1 text-sm">
            当前密码
            <input
              type="password"
              className="min-h-11 rounded-lg border border-slate-300 px-3"
              value={currentPassword}
              onChange={(e) => setCurrent(e.target.value)}
            />
          </label>
        ) : null}
        <label className="flex flex-col gap-1 text-sm">
          新密码
          <input
            type="password"
            className="min-h-11 rounded-lg border border-slate-300 px-3"
            value={newPassword}
            onChange={(e) => setNew(e.target.value)}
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
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={revokeOthers}
            onChange={(e) => setRevokeOthers(e.target.checked)}
          />
          同时退出其他设备
        </label>
        {error ? <p className="text-sm text-red-600">{error}</p> : null}
        <Button type="submit">保存</Button>
      </form>
    </main>
  );
}
