import { mfaCodeRequestSchema } from '@privatechat/shared';
import { Button } from '@privatechat/ui';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { ApiError } from '../lib/api.js';
import { useAdminAuth } from '../providers/AdminAuthProvider.js';

export function MfaPage() {
  const auth = useAdminAuth();
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const parsed = mfaCodeRequestSchema.safeParse({ code });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? '请输入验证码');
      return;
    }
    setSubmitting(true);
    try {
      await auth.verifyMfa(parsed.data.code);
      void navigate('/', { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '验证失败');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 px-6 py-10">
      <h1 className="text-2xl font-semibold">身份验证</h1>
      <p className="text-sm text-slate-600">请输入身份验证器中的 6 位码或恢复码。</p>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          void onSubmit(e);
        }}
      >
        <input
          className="min-h-11 rounded-lg border border-slate-300 px-3"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          autoComplete="one-time-code"
        />
        {error ? <p className="text-sm text-red-600">{error}</p> : null}
        <Button type="submit" disabled={submitting}>
          进入后台
        </Button>
      </form>
    </main>
  );
}
