import {
  type AdminCustomerListResponse,
  type AdminCustomerSummary,
  CHAT_HTTP_SYNC_INTERVAL_MS,
  CUSTOMER_SORTS,
  type CustomerSort,
} from '@privatechat/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import type { Socket } from 'socket.io-client';
import { BrowserHint } from '../components/BrowserHint.js';
import { ChatComposer } from '../components/ChatComposer.js';
import { InstallPrompt } from '../components/InstallPrompt.js';
import { CustomerDetailPanel } from '../components/CustomerDetailPanel.js';
import { MessageList } from '../components/MessageList.js';
import { NotifyPrompt } from '../components/NotifyPrompt.js';
import { SoundPrompt } from '../components/SoundPrompt.js';
import { syncUnreadAppBadge } from '../lib/app-badge.js';
import { apiGet } from '../lib/api.js';
import { alertIncomingCustomerMessage } from '../lib/incoming-alert.js';
import { loadPrefs } from '../lib/prefs.js';
import { unlockAudio } from '../lib/notify-sound.js';
import { connectAdminSocket, type SocketStatus } from '../lib/chat/admin-socket.js';
import { useAdminChat } from '../lib/chat/useAdminChat.js';
import { useAdminAuth } from '../providers/AdminAuthProvider.js';

type MobileView = 'list' | 'chat' | 'detail';

function socketStatusLabel(status: SocketStatus): string {
  if (status === 'connected') return '已连接';
  if (status === 'connecting') return '连接中…（可先发送消息）';
  return '未连接（可先发送消息）';
}

function buildQuery(params: {
  q: string;
  sort: CustomerSort;
  unreadOnly: boolean;
  cursor?: string;
}): string {
  const sp = new URLSearchParams();
  if (params.q.trim()) sp.set('q', params.q.trim());
  sp.set('sort', params.sort);
  if (params.unreadOnly) sp.set('unreadOnly', 'true');
  if (params.cursor) sp.set('cursor', params.cursor);
  return sp.toString();
}

export function InboxPage() {
  const auth = useAdminAuth();
  const [items, setItems] = useState<AdminCustomerSummary[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<CustomerSort>('lastMessage');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mobileView, setMobileView] = useState<MobileView>('list');
  const [socketStatus, setSocketStatus] = useState<SocketStatus>('disconnected');
  const [totalUnread, setTotalUnread] = useState(0);
  const [socket, setSocket] = useState<Socket | null>(null);
  const listVersion = useRef(0);

  const selected = items.find((c) => c.id === selectedId) ?? null;

  const loadList = useCallback(
    async (append = false, cursor?: string | null) => {
      const query = buildQuery({ q, sort, unreadOnly, cursor: cursor ?? undefined });
      const data = await apiGet<AdminCustomerListResponse>(`/api/a/customers?${query}`);
      listVersion.current += 1;
      setItems((prev) => (append ? [...prev, ...data.items] : data.items));
      setNextCursor(data.nextCursor);
      if (!append && data.items.length > 0) {
        setSelectedId((prev) => prev ?? data.items[0]!.id);
      }
    },
    [q, sort, unreadOnly],
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadList(false);
    }, 200);
    return () => window.clearTimeout(timer);
  }, [loadList]);

  useEffect(() => {
    void apiGet<{ totalUnread: number }>('/api/a/unread-summary').then((s) =>
      setTotalUnread(s.totalUnread),
    );
  }, [items, selectedId]);

  useEffect(() => {
    document.title = totalUnread > 0 ? `(${totalUnread}) 运营后台` : '运营后台';
    syncUnreadAppBadge(totalUnread);
  }, [totalUnread]);

  useEffect(() => {
    const socket = connectAdminSocket({
      onStatus: setSocketStatus,
      onMessageNew: (msg) => {
        alertIncomingCustomerMessage(msg);
        void loadList(false);
        void apiGet<{ totalUnread: number }>('/api/a/unread-summary').then((s) =>
          setTotalUnread(s.totalUnread),
        );
      },
      onUnreadUpdate: () => {
        void loadList(false);
        void apiGet<{ totalUnread: number }>('/api/a/unread-summary').then((s) =>
          setTotalUnread(s.totalUnread),
        );
      },
      onSessionRevoked: () => {
        void auth.logout();
      },
    });
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 建立运营 Socket 连接
    setSocket(socket);
    return () => {
      socket.disconnect();
      setSocket(null);
    };
  }, [auth, loadList]);

  /** 收件箱列表与未读数定时补齐（不依赖 Socket）。 */
  useEffect(() => {
    const refresh = () => {
      void loadList(false);
      void apiGet<{ totalUnread: number }>('/api/a/unread-summary').then((s) =>
        setTotalUnread(s.totalUnread),
      );
    };
    const id = window.setInterval(refresh, CHAT_HTTP_SYNC_INTERVAL_MS);
    refresh();
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    window.addEventListener('focus', onVisible);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('focus', onVisible);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [loadList]);

  useEffect(() => {
    if (loadPrefs().soundEnabled) unlockAudio();
  }, []);

  const [convId, setConvId] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedId) return;
    void apiGet<{ conversationId: string }>(`/api/a/customers/${selectedId}`).then((d) =>
      setConvId(d.conversationId),
    );
  }, [selectedId]);

  const patchSelectedUnread = useCallback((unreadCount: number) => {
    if (!selectedId) return;
    setItems((prev) =>
      prev.map((c) => (c.id === selectedId ? { ...c, unreadCount } : c)),
    );
    void apiGet<{ totalUnread: number }>('/api/a/unread-summary').then((s) =>
      setTotalUnread(s.totalUnread),
    );
  }, [selectedId]);

  const chat = useAdminChat(
    convId,
    socket,
    socketStatus,
    Boolean(selectedId && convId),
    patchSelectedUnread,
  );

  const listPanel = (
    <section className="flex h-full min-h-0 flex-col border-r border-slate-200 bg-white">
      <header className="safe-top space-y-2 border-b border-slate-200 p-3">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-lg font-semibold">收件箱</h1>
          <Link to="/settings" className="text-sm text-slate-700 underline">
            设置
          </Link>
        </div>
        <input
          className="min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
          placeholder="搜索编号、昵称、姓名、手机"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <div className="flex flex-wrap gap-2 text-sm">
          <select
            className="rounded border border-slate-300 px-2 py-1"
            value={sort}
            onChange={(e) => setSort(e.target.value as CustomerSort)}
          >
            {CUSTOMER_SORTS.map((s) => (
              <option key={s} value={s}>
                {s === 'lastMessage' ? '最近消息' : s === 'registered' ? '注册时间' : '最后活跃'}
              </option>
            ))}
          </select>
          <label className="flex items-center gap-1">
            <input
              type="checkbox"
              checked={unreadOnly}
              onChange={(e) => setUnreadOnly(e.target.checked)}
            />
            仅未读
          </label>
        </div>
      </header>
      <ul className="flex-1 overflow-y-auto">
        {items.map((c) => (
          <li key={c.id}>
            <button
              type="button"
              className={`flex w-full flex-col gap-0.5 border-b border-slate-100 px-3 py-3 text-left ${
                c.id === selectedId ? 'bg-slate-100' : ''
              } ${c.unreadCount > 0 ? 'font-semibold' : ''}`}
              onClick={() => {
                setSelectedId(c.id);
                setMobileView('chat');
              }}
            >
              <span className="flex items-center justify-between gap-2">
                <span>{c.nickname}</span>
                {c.unreadCount > 0 ? (
                  <span className="rounded-full bg-red-600 px-2 text-xs text-white">
                    {c.unreadCount}
                  </span>
                ) : null}
              </span>
              <span className="text-xs text-slate-500">{c.loginCode}</span>
            </button>
          </li>
        ))}
      </ul>
      {nextCursor ? (
        <button
          type="button"
          className="border-t py-2 text-sm text-slate-700 underline"
          onClick={() => void loadList(true, nextCursor)}
        >
          加载更多
        </button>
      ) : null}
    </section>
  );

  const chatPanel = (
    <section className="flex h-full min-h-0 flex-col bg-slate-50">
      {selected ? (
        <>
          <header className="safe-top flex items-center justify-between border-b border-slate-200 bg-white px-3 py-2">
            {motionBack()}
            <div>
              <p className="font-medium">{selected.nickname}</p>
              <p className="text-xs text-slate-500">{socketStatusLabel(socketStatus)}</p>
              <p className="text-xs text-amber-700">
                对话与列表约每 {CHAT_HTTP_SYNC_INTERVAL_MS / 1000} 秒自动同步，无需刷新页面。
              </p>
            </div>
            <button
              type="button"
              className="text-sm text-slate-700 underline lg:hidden"
              onClick={() => setMobileView('detail')}
            >
              资料
            </button>
            <button
              type="button"
              className="hidden text-sm text-slate-700 underline lg:inline"
              onClick={() => setMobileView('detail')}
            >
              资料
            </button>
          </header>
          <MessageList
            messages={chat.messages}
            cursors={chat.conversation?.cursors}
            loading={chat.loading}
            onLoadOlder={() => void chat.loadOlder()}
          />
          {chat.conversation?.customerStatus !== 'active' ? (
            <p className="bg-amber-50 px-3 py-2 text-sm text-amber-900">
              客户已停用或注销，无法发送消息。
            </p>
          ) : null}
          <ChatComposer
            disabled={chat.loading || !chat.canSend}
            sending={chat.sending}
            onSendText={(t) => void chat.sendText(t)}
            onSendImage={(f) => void chat.sendImage(f)}
          />
        </>
      ) : (
        <div className="flex flex-1 items-center justify-center text-slate-500">请选择客户</div>
      )}
    </section>
  );

  function motionBack() {
    return (
      <button
        type="button"
        className="mr-2 text-sm underline lg:hidden"
        onClick={() => setMobileView('list')}
      >
        返回
      </button>
    );
  }

  const detailPanel = (
    <div className="h-full min-h-0">
      <header className="safe-top border-b border-slate-200 bg-white px-3 py-2 lg:hidden">
        <button type="button" className="text-sm underline" onClick={() => setMobileView('chat')}>
          返回聊天
        </button>
      </header>
      <CustomerDetailPanel
        customerId={selectedId}
        onUpdated={() => {
          void loadList(false);
        }}
      />
    </div>
  );

  return (
    <div className="flex min-h-dvh flex-col">
      <BrowserHint />
      <InstallPrompt />
      <SoundPrompt onEnable={() => chat.toggleSound(true)} />
      <NotifyPrompt />
      <div className="grid h-dvh min-h-0 grid-cols-1 lg:grid-cols-[minmax(240px,320px)_1fr_minmax(280px,360px)]">
        <div className={`min-h-0 ${mobileView === 'list' ? 'block' : 'hidden lg:block'}`}>
          {listPanel}
        </div>
        <div
          key={selectedId ?? 'none'}
          className={`min-h-0 ${mobileView === 'chat' ? 'block' : 'hidden lg:block'}`}
        >
          {chatPanel}
        </div>
        <div
          className={`min-h-0 ${mobileView === 'detail' ? 'block' : 'hidden lg:block'} lg:block`}
        >
          {detailPanel}
        </div>
      </div>
    </div>
  );
}
