import type { HealthResponse } from '@privatechat/shared';
import { StatusBadge } from '@privatechat/ui';
import { useEffect, useState } from 'react';
import { fetchHealth } from '../api/health.js';

type State =
  { kind: 'loading' } | { kind: 'loaded'; health: HealthResponse } | { kind: 'unreachable' };

export function SystemStatusPage() {
  const [state, setState] = useState<State>({ kind: 'loading' });

  useEffect(() => {
    const controller = new AbortController();
    fetchHealth(controller.signal).then(
      (health) => setState({ kind: 'loaded', health }),
      () => {
        if (!controller.signal.aborted) setState({ kind: 'unreachable' });
      },
    );
    return () => controller.abort();
  }, []);

  return (
    <main className="mx-auto flex min-h-full max-w-3xl flex-col gap-6 px-4 py-8 sm:px-8">
      <h1 className="text-2xl font-semibold text-slate-900">PrivateChat 管理后台</h1>
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="mb-3 text-lg font-medium text-slate-800">系统状态</h2>
        <StatusView state={state} />
      </section>
    </main>
  );
}

function StatusView({ state }: { state: State }) {
  switch (state.kind) {
    case 'loading':
      return <StatusBadge tone="pending" label="正在检查…" />;
    case 'unreachable':
      return <StatusBadge tone="error" label="无法连接服务器" />;
    case 'loaded':
      return state.health.database === 'up' ? (
        <StatusBadge tone="ok" label="服务正常" />
      ) : (
        <StatusBadge tone="warning" label="数据库未连接" />
      );
  }
}
