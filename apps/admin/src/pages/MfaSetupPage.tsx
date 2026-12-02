import { mfaCodeRequestSchema } from '@privatechat/shared';
import { Button } from '@privatechat/ui';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { ApiError, formatApiError } from '../lib/api.js';
import { useAdminAuth } from '../providers/AdminAuthProvider.js';

export function MfaSetupPage() {
  const auth = useAdminAuth();
  const navigate = useNavigate();
  const [otpauthUrl, setOtpauthUrl] = useState('');
  const [secret, setSecret] = useState('');
  const [code, setCode] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    void auth.beginMfaSetup().then((info) => {
      setOtpauthUrl(info.otpauthUrl);
      setSecret(info.secret);
    });
  }, [auth]);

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
      const res = await auth.completeMfaSetup(parsed.data.code);
      setRecoveryCodes(res.recoveryCodes);
    } catch (err) {
      setError(err instanceof ApiError ? formatApiError(err) : '绑定失败');
    } finally {
      setSubmitting(false);
    }
  };

  if (recoveryCodes) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-lg flex-col gap-4 px-6 py-10">
        <h1 className="text-2xl font-semibold">请妥善保存恢复码</h1>
        <p className="text-sm text-slate-600">每个恢复码只能使用一次。</p>
        <ul className="rounded border bg-slate-50 p-4 font-mono text-sm">
          {recoveryCodes.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
        <Button type="button" onClick={() => void navigate('/', { replace: true })}>
          进入后台
        </Button>
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col gap-4 px-6 py-10">
      <h1 className="text-2xl font-semibold">绑定身份验证器</h1>
      <p className="break-all text-xs text-slate-600">{otpauthUrl}</p>
      <p className="text-sm">
        手动密钥：<span className="font-mono">{secret}</span>
      </p>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          void onSubmit(e);
        }}
      >
        <input
          className="min-h-11 rounded-lg border border-slate-300 px-3"
          placeholder="输入 6 位验证码"
          value={code}
          onChange={(e) => setCode(e.target.value)}
        />
        {error ? <p className="text-sm text-red-600">{error}</p> : null}
        <Button type="submit" disabled={submitting}>
          完成绑定
        </Button>
      </form>
    </main>
  );
}
