import {
  type AdminCustomerDetail,
  type AdminCustomerNote,
  type AdminCustomerSession,
  deleteCustomerRequestSchema,
  ErrorCode,
  updateAdminNoteRequestSchema,
} from '@privatechat/shared';
import { Button } from '@privatechat/ui';
import { useCallback, useEffect, useState } from 'react';
import { ApiError, apiDelete, apiGet, apiPatch, apiPost } from '../lib/api.js';
import { ReauthDialog } from './ReauthDialog.js';
export function CustomerDetailPanel(props: { customerId: string | null; onUpdated: () => void }) {
  const [detail, setDetail] = useState<AdminCustomerDetail | null>(null);
  const [notes, setNotes] = useState<AdminCustomerNote[]>([]);
  const [sessions, setSessions] = useState<AdminCustomerSession[]>([]);
  const [noteDraft, setNoteDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [reauthOpen, setReauthOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<(() => Promise<void>) | null>(null);
  const [deleteCode, setDeleteCode] = useState('');
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editingContent, setEditingContent] = useState('');

  const load = useCallback(async (id: string) => {
    setError(null);
    const [d, n, s] = await Promise.all([
      apiGet<AdminCustomerDetail>(`/api/a/customers/${id}`),
      apiGet<AdminCustomerNote[]>(`/api/a/customers/${id}/notes`),
      apiGet<AdminCustomerSession[]>(`/api/a/customers/${id}/sessions`),
    ]);
    setDetail(d);
    setNotes(n);
    setSessions(s);
  }, []);

  useEffect(() => {
    if (!props.customerId) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 切换客户时拉取详情
    void load(props.customerId).catch(() => setError('加载客户资料失败'));
  }, [props.customerId, load]);

  const runSensitive = (action: () => Promise<void>) => {
    void (async () => {
      try {
        await action();
        if (props.customerId) await load(props.customerId);
        props.onUpdated();
      } catch (err) {
        if (err instanceof ApiError && err.code === ErrorCode.ADMIN_REAUTH_REQUIRED) {
          setPendingAction(() => action);
          setReauthOpen(true);
          return;
        }
        setError(err instanceof ApiError ? err.message : '操作失败');
      }
    })();
  };

  if (!props.customerId) {
    return (
      <aside className="border-l border-slate-200 bg-slate-50 p-6 text-sm text-slate-500">
        选择客户以查看资料与备注
      </aside>
    );
  }

  if (!detail || detail.id !== props.customerId) {
    return <aside className="border-l border-slate-200 bg-white p-6">加载中…</aside>;
  }

  const saveProfile = () => {
    void (async () => {
      try {
        const next = await apiPatch<AdminCustomerDetail>(`/api/a/customers/${detail.id}`, {
          nickname: detail.nickname,
          realName: detail.realName,
          phone: detail.phone,
        });
        setDetail(next);
        props.onUpdated();
      } catch (err) {
        setError(err instanceof ApiError ? err.message : '保存失败');
      }
    })();
  };

  const addNote = () => {
    const content = noteDraft.trim();
    if (!content) return;
    void (async () => {
      await apiPost(`/api/a/customers/${detail.id}/notes`, { content });
      setNoteDraft('');
      await load(detail.id);
    })();
  };

  const saveNoteEdit = (noteId: string) => {
    const parsed = updateAdminNoteRequestSchema.safeParse({ content: editingContent.trim() });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? '备注内容无效');
      return;
    }
    void (async () => {
      await apiPatch(`/api/a/customers/${detail.id}/notes/${noteId}`, parsed.data);
      setEditingNoteId(null);
      setEditingContent('');
      await load(detail.id);
    })();
  };

  return (
    <aside className="flex h-full flex-col overflow-y-auto border-l border-slate-200 bg-white">
      <ReauthDialog
        open={reauthOpen}
        onClose={() => setReauthOpen(false)}
        onDone={() => {
          if (pendingAction) void pendingAction().then(() => setPendingAction(null));
        }}
      />
      <div className="space-y-4 p-4">
        <h2 className="text-lg font-semibold">客户资料</h2>
        {error ? <p className="text-sm text-red-600">{error}</p> : null}
        <p className="text-sm text-slate-600">
          登录编号：<span className="font-mono">{detail.loginCode}</span>
        </p>
        <p className="text-sm text-slate-600">状态：{detail.status}</p>
        {detail.lastTimezone ? (
          <p className="text-sm text-slate-600">客户时区：{detail.lastTimezone}</p>
        ) : null}
        <label className="flex flex-col gap-1 text-sm">
          昵称
          <input
            className="min-h-10 rounded border border-slate-300 px-2"
            value={detail.nickname}
            onChange={(e) => setDetail({ ...detail, nickname: e.target.value })}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          真实姓名
          <input
            className="min-h-10 rounded border border-slate-300 px-2"
            value={detail.realName ?? ''}
            onChange={(e) => setDetail({ ...detail, realName: e.target.value || null })}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          手机号
          <input
            className="min-h-10 rounded border border-slate-300 px-2"
            value={detail.phone ?? ''}
            onChange={(e) => setDetail({ ...detail, phone: e.target.value || null })}
          />
        </label>
        <Button type="button" onClick={saveProfile}>
          保存资料
        </Button>

        <section>
          <h3 className="font-medium">内部备注</h3>
          <ul className="mt-2 space-y-2 text-sm">
            {notes.map((n) => (
              <li key={n.id} className="rounded border border-slate-200 p-2">
                {editingNoteId === n.id ? (
                  <>
                    <textarea
                      className="w-full rounded border border-slate-300 p-2 text-sm"
                      rows={3}
                      value={editingContent}
                      onChange={(e) => setEditingContent(e.target.value)}
                    />
                    <div className="mt-2 flex gap-2">
                      <Button
                        type="button"
                        className="min-h-8 px-2 text-xs"
                        onClick={() => saveNoteEdit(n.id)}
                      >
                        保存
                      </Button>
                      <button
                        type="button"
                        className="text-xs text-slate-600 underline"
                        onClick={() => {
                          setEditingNoteId(null);
                          setEditingContent('');
                        }}
                      >
                        取消
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <p className="whitespace-pre-wrap">{n.content}</p>
                    <p className="mt-1 text-xs text-slate-500">
                      {n.authorDisplayName} · {new Date(n.updatedAt).toLocaleString()}
                    </p>
                    <div className="mt-1 flex gap-3">
                      <button
                        type="button"
                        className="text-xs text-slate-700 underline"
                        onClick={() => {
                          setEditingNoteId(n.id);
                          setEditingContent(n.content);
                        }}
                      >
                        编辑
                      </button>
                      <button
                        type="button"
                        className="text-xs text-red-700 underline"
                        onClick={() =>
                          void apiDelete(`/api/a/customers/${detail.id}/notes/${n.id}`).then(() =>
                            load(detail.id),
                          )
                        }
                      >
                        删除
                      </button>
                    </div>
                  </>
                )}
              </li>
            ))}
          </ul>
          <textarea
            className="mt-2 w-full rounded border border-slate-300 p-2 text-sm"
            rows={3}
            value={noteDraft}
            onChange={(e) => setNoteDraft(e.target.value)}
            placeholder="添加备注（客户不可见）"
          />
          <Button type="button" className="mt-2" onClick={addNote}>
            添加备注
          </Button>
        </section>

        <section className="space-y-2">
          <h3 className="font-medium">设备会话</h3>
          {sessions.map((s) => (
            <div key={s.id} className="flex items-center justify-between text-sm">
              <span>
                {s.deviceType} · {new Date(s.lastActiveAt).toLocaleString()}
              </span>
              <button
                type="button"
                className="text-red-700 underline"
                onClick={() =>
                  runSensitive(() => apiDelete(`/api/a/customers/${detail.id}/sessions/${s.id}`))
                }
              >
                撤销
              </button>
            </div>
          ))}
        </section>

        <section className="flex flex-col gap-2">
          {detail.status === 'active' ? (
            <Button
              type="button"
              variant="secondary"
              onClick={() =>
                runSensitive(() => apiPost(`/api/a/customers/${detail.id}/disable`, {}))
              }
            >
              停用账号
            </Button>
          ) : detail.status === 'disabled' ? (
            <Button
              type="button"
              onClick={() => void apiPost(`/api/a/customers/${detail.id}/enable`)}
            >
              恢复账号
            </Button>
          ) : null}
          <Button
            type="button"
            variant="secondary"
            onClick={() =>
              runSensitive(async () => {
                const res = await apiPost<{ temporaryPassword: string }>(
                  `/api/a/customers/${detail.id}/password-reset`,
                );
                window.prompt('临时密码（仅显示一次）', res.temporaryPassword);
              })
            }
          >
            重置密码
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={() =>
              runSensitive(async () => {
                const res = await apiPost<{ url: string }>(
                  `/api/a/customers/${detail.id}/recovery-links`,
                );
                window.prompt('恢复链接（仅显示一次）', res.url);
              })
            }
          >
            生成恢复链接
          </Button>
          <div className="rounded border border-red-200 bg-red-50 p-2">
            <p className="text-sm text-red-800">注销账号不可撤销</p>
            <input
              className="mt-2 w-full rounded border px-2 py-1 text-sm"
              placeholder={`输入 ${detail.loginCode} 确认`}
              value={deleteCode}
              onChange={(e) => setDeleteCode(e.target.value)}
            />
            <Button
              type="button"
              className="mt-2"
              onClick={() => {
                const body = { confirmLoginCode: deleteCode };
                const parsed = deleteCustomerRequestSchema.safeParse(body);
                if (!parsed.success) {
                  setError('请输入正确的登录编号');
                  return;
                }
                runSensitive(() => apiPost(`/api/a/customers/${detail.id}/delete`, parsed.data));
              }}
            >
              注销客户
            </Button>
          </div>
        </section>
      </div>
    </aside>
  );
}
