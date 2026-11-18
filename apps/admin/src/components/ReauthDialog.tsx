import { Button } from '@privatechat/ui';
import { useState } from 'react';
import { ApiError } from '../lib/api.js';
import { useAdminAuth } from '../providers/AdminAuthProvider.js';

export function ReauthDialog(props: { open: boolean; onClose: () => void; onDone: () => void }) {
  const auth = useAdminAuth();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!props.open) return null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await auth.reauth(code);
      setCode('');
      props.onDone();
      props.onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '验证失败');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <form
        className="w-full max-w-sm rounded-xl bg-white p-5 shadow-lg"
        onSubmit={(e) => {
          void submit(e);
        }}
      >
        <h2 className="text-lg font-semibold">再次验证</h2>
        <p className="mt-1 text-sm text-slate-600">敏感操作需要输入身份验证器或恢复码。</p>
        <input
          className="mt-4 min-h-11 w-full rounded-lg border border-slate-300 px-3"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          autoComplete="one-time-code"
        />
        {error ? <p className="mt-2 text-sm text-red-600">{error}</p> : null}
        <div className="mt-4 flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={props.onClose}>
            取消
          </Button>
          <Button type="submit" disabled={busy}>
            确认
          </Button>
        </div>
      </form>
    </div>
  );
}
