import { customerRegisterRequestSchema, CUSTOMER_PASSWORD_MIN_LENGTH } from '@privatechat/shared';
import { Button } from '@privatechat/ui';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { ApiError, formatApiError } from '../lib/api.js';
import { useAuth } from '../providers/AuthProvider.js';

export function RegisterPage() {
  const auth = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState<boolean | null>(null);
  const [nickname, setNickname] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');
  const [website, setWebsite] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    void (async () => {
      try {
        const status = await auth.registrationStatus();
        setOpen(status.open);
      } catch {
        setOpen(false);
      }
    })();
  }, [auth]);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const body = {
      nickname,
      password,
      passwordConfirm,
      website,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    };
    const parsed = customerRegisterRequestSchema.safeParse(body);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? '请检查输入');
      return;
    }
    setSubmitting(true);
    try {
      const res = await auth.register(parsed.data);
      await auth.refresh();
      void navigate('/register/success', { state: { loginCode: res.loginCode } });
    } catch (err) {
      if (err instanceof ApiError && err.code === 'REGISTRATION_CLOSED') {
        setOpen(false);
      }
      setError(err instanceof ApiError ? formatApiError(err) : '注册失败');
    } finally {
      setSubmitting(false);
    }
  };

  if (open === null) {
    return (
      <main className="flex min-h-dvh items-center justify-center text-slate-600">加载中…</main>
    );
  }

  if (open === false) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 px-6 py-10 text-center">
        <h1 className="text-2xl font-semibold">暂不开放注册</h1>
        <p className="text-slate-600">请联系运营者获取账号。</p>
        <Link to="/login" className="text-emerald-700 underline">
          去登录
        </Link>
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-6 px-6 py-10">
      <header>
        <h1 className="text-2xl font-semibold text-slate-900">注册</h1>
        <p className="mt-2 text-sm text-slate-600">注册成功后会生成唯一登录编号，请妥善保存。</p>
      </header>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          void onSubmit(e);
        }}
      >
        <input
          tabIndex={-1}
          autoComplete="off"
          aria-hidden
          className="hidden"
          name="website"
          value={website}
          onChange={(e) => setWebsite(e.target.value)}
        />
        <label className="flex flex-col gap-1 text-sm text-slate-700">
          昵称
          <input
            className="min-h-11 rounded-lg border border-slate-300 px-3 text-base"
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
            required
          />
        </label>
        <label className="flex flex-col gap-1 text-sm text-slate-700">
          密码
          <input
            type="password"
            className="min-h-11 rounded-lg border border-slate-300 px-3 text-base"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="new-password"
          />
          <span className="text-xs text-slate-500">
            至少 {CUSTOMER_PASSWORD_MIN_LENGTH}{' '}
            位，避免 123456、111111 等常见弱密码，且至少包含 4 种不同字符。
          </span>
        </label>
        <label className="flex flex-col gap-1 text-sm text-slate-700">
          确认密码
          <input
            type="password"
            className="min-h-11 rounded-lg border border-slate-300 px-3 text-base"
            value={passwordConfirm}
            onChange={(e) => setPasswordConfirm(e.target.value)}
            autoComplete="new-password"
          />
        </label>
        {error ? <p className="text-sm text-red-600">{error}</p> : null}
        <Button type="submit" disabled={submitting}>
          {submitting ? '提交中…' : '注册'}
        </Button>
      </form>
      <p className="text-center text-sm text-slate-600">
        已有账号？{' '}
        <Link to="/login" className="text-emerald-700 underline">
          登录
        </Link>
      </p>
    </main>
  );
}
