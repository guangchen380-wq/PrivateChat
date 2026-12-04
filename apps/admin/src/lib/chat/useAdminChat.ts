import type {
  AdminConversationResponse,
  ChatMessage,
  ChatSide,
  ConversationCursors,
  MessageHistoryResponse,
  MessageSyncResponse,
} from '@privatechat/shared';
import { CHAT_HTTP_SYNC_INTERVAL_MS } from '@privatechat/shared';
import type { Socket } from 'socket.io-client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiGet, apiPost, apiUpload } from '../api.js';
import { loadPrefs, savePrefs } from '../prefs.js';
import { notifyIncomingChatMessage } from '../browser-notify.js';
import { playMessagePing, unlockAudio } from '../notify-sound.js';
import { emitDelivered, emitRead, emitViewing, joinConversation } from './admin-socket.js';
import type { SocketStatus } from './admin-socket.js';

function mergeMessages(existing: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  const map = new Map<string, ChatMessage>();
  for (const m of [...existing, ...incoming]) map.set(m.seq, m);
  return [...map.values()].sort((a, b) => {
    const left = BigInt(a.seq);
    const right = BigInt(b.seq);
    if (left < right) return -1;
    if (left > right) return 1;
    return 0;
  });
}

function maxSeqString(a: string, b: string): string {
  return BigInt(a) >= BigInt(b) ? a : b;
}

function patchCustomerCursors(
  cursors: ConversationCursors,
  patch: Partial<Pick<ConversationCursors, 'customerDeliveredSeq' | 'customerReadSeq'>>,
): ConversationCursors {
  return {
    ...cursors,
    customerDeliveredSeq: patch.customerDeliveredSeq
      ? maxSeqString(cursors.customerDeliveredSeq, patch.customerDeliveredSeq)
      : cursors.customerDeliveredSeq,
    customerReadSeq: patch.customerReadSeq
      ? maxSeqString(cursors.customerReadSeq, patch.customerReadSeq)
      : cursors.customerReadSeq,
  };
}

export function useAdminChat(
  conversationId: string | null,
  socket: Socket | null,
  socketStatus: SocketStatus,
  enabled: boolean,
) {
  const [conversation, setConversation] = useState<AdminConversationResponse | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const messagesRef = useRef<ChatMessage[]>([]);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  const ingest = useCallback((items: ChatMessage[]) => {
    setMessages((prev) => mergeMessages(prev, items));
  }, []);

  const loadInitial = useCallback(async (convId: string) => {
    setLoading(true);
    try {
      const conv = await apiGet<AdminConversationResponse>(`/api/a/conversations/${convId}`);
      setConversation(conv);
      const history = await apiGet<MessageHistoryResponse>(
        `/api/a/conversations/${convId}/messages?limit=30`,
      );
      setMessages(history.items.slice().reverse());
    } finally {
      setLoading(false);
    }
  }, []);

  const notifyCustomerMessages = useCallback((known: Set<string>, items: ChatMessage[]) => {
    const prefs = loadPrefs();
    for (const msg of items) {
      if (known.has(msg.seq) || msg.senderType !== 'customer') continue;
      if (prefs.soundEnabled && document.visibilityState === 'visible') playMessagePing();
      notifyIncomingChatMessage(msg, {
        title: '运营后台',
        notifyEnabled: prefs.notifyEnabled,
        incomingFrom: 'customer',
      });
    }
  }, []);

  const syncAfter = useCallback(
    async (convId: string, afterSeq: string) => {
      const known = new Set(messagesRef.current.map((m) => m.seq));
      const data = await apiGet<MessageSyncResponse>(
        `/api/a/conversations/${convId}/sync?afterSeq=${afterSeq}`,
      );
      notifyCustomerMessages(known, data.items);
      ingest(data.items);
      setConversation((prev) =>
        prev
          ? {
              ...prev,
              lastSeq: data.lastSeq,
              unreadCount: data.unreadCount,
              cursors: data.cursors,
            }
          : prev,
      );
      return data;
    },
    [ingest, notifyCustomerMessages],
  );

  const pullLatest = useCallback(
    async (convId: string) => {
      const last = messagesRef.current.at(-1)?.seq ?? '0';
      await syncAfter(convId, last).catch(() => undefined);
      if (!socket?.connected || document.visibilityState !== 'visible') return;
      const newest = messagesRef.current.at(-1);
      if (!newest) return;
      emitDelivered(socket, convId, newest.seq);
      emitViewing(socket, convId, true);
      emitRead(socket, convId, newest.seq);
    },
    [socket, syncAfter],
  );

  useEffect(() => {
    if (!enabled || !conversationId) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 切换会话时清空并拉取历史
    setMessages([]);
    void loadInitial(conversationId);
    if (socket) joinConversation(socket, conversationId);
  }, [enabled, conversationId, loadInitial, socket]);

  useEffect(() => {
    if (!socket || !conversationId || !enabled) return;

    const onStatus = (payload: {
      conversationId: string;
      deliveredSeq: string;
      side: ChatSide;
    }) => {
      if (payload.conversationId !== conversationId || payload.side !== 'customer') return;
      setConversation((prev) =>
        prev
          ? {
              ...prev,
              cursors: patchCustomerCursors(prev.cursors, {
                customerDeliveredSeq: payload.deliveredSeq,
              }),
            }
          : prev,
      );
    };

    const onRead = (payload: { conversationId: string; readSeq: string; side: ChatSide }) => {
      if (payload.conversationId !== conversationId || payload.side !== 'customer') return;
      setConversation((prev) =>
        prev
          ? {
              ...prev,
              cursors: patchCustomerCursors(prev.cursors, { customerReadSeq: payload.readSeq }),
            }
          : prev,
      );
    };

    socket.on('message:status', onStatus);
    socket.on('message:read_update', onRead);

    const onNew = (msg: ChatMessage) => {
      if (msg.conversationId !== conversationId) return;
      ingest([msg]);
      const prefs = loadPrefs();
      if (msg.senderType === 'customer') {
        if (prefs.soundEnabled && document.visibilityState === 'visible') playMessagePing();
        notifyIncomingChatMessage(msg, {
          title: '运营后台',
          notifyEnabled: prefs.notifyEnabled,
          incomingFrom: 'customer',
        });
      }
      void (async () => {
        const conv = await apiGet<AdminConversationResponse>(
          `/api/a/conversations/${conversationId}`,
        );
        setConversation(conv);
        emitDelivered(socket, conversationId, msg.seq);
        if (document.visibilityState === 'visible') {
          emitViewing(socket, conversationId, true);
          emitRead(socket, conversationId, msg.seq);
        }
      })();
    };

    socket.on('message:new', onNew);

    const onConnect = () => {
      void pullLatest(conversationId);
    };
    if (socket.connected) onConnect();
    socket.on('connect', onConnect);

    return () => {
      socket.off('message:status', onStatus);
      socket.off('message:read_update', onRead);
      socket.off('message:new', onNew);
      socket.off('connect', onConnect);
    };
  }, [socket, conversationId, enabled, ingest, pullLatest]);

  useEffect(() => {
    if (!socket || !conversationId || !enabled || socketStatus !== 'connected') return;

    const onVis = () => {
      const visible = document.visibilityState === 'visible';
      emitViewing(socket, conversationId, visible);
      if (visible) {
        const last = messagesRef.current.at(-1)?.seq;
        if (last) emitRead(socket, conversationId, last);
      }
    };
    document.addEventListener('visibilitychange', onVis);
    onVis();
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [socket, conversationId, enabled, socketStatus]);

  /**
   * 定时 HTTP 同步（含 Socket 显示已连接但推送失败的情况），保证无需刷新即可看到新消息。
   */
  useEffect(() => {
    if (!enabled || !conversationId) return;
    const tick = () => {
      if (document.visibilityState !== 'visible') return;
      void pullLatest(conversationId);
    };
    const id = setInterval(tick, CHAT_HTTP_SYNC_INTERVAL_MS);
    tick();
    const onVisible = () => {
      if (document.visibilityState === 'visible') void pullLatest(conversationId);
    };
    window.addEventListener('focus', onVisible);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(id);
      window.removeEventListener('focus', onVisible);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [enabled, conversationId, pullLatest]);

  const sendText = useCallback(
    async (text: string) => {
      if (!conversationId || sending) return;
      const trimmed = text.trim();
      if (!trimmed) return;
      setSending(true);
      try {
        const msg = await apiPost<ChatMessage>(`/api/a/conversations/${conversationId}/messages`, {
          clientMessageId: crypto.randomUUID(),
          kind: 'text',
          text: trimmed,
        });
        ingest([msg]);
        const conv = await apiGet<AdminConversationResponse>(
          `/api/a/conversations/${conversationId}`,
        );
        setConversation(conv);
      } finally {
        setSending(false);
      }
    },
    [conversationId, sending, ingest],
  );

  const sendImage = useCallback(
    async (file: File) => {
      if (!conversationId || sending) return;
      setSending(true);
      try {
        const { attachmentId } = await apiUpload<{ attachmentId: string }>(
          `/api/a/conversations/${conversationId}/attachments`,
          file,
        );
        const msg = await apiPost<ChatMessage>(`/api/a/conversations/${conversationId}/messages`, {
          clientMessageId: crypto.randomUUID(),
          kind: 'image',
          attachmentId,
        });
        ingest([msg]);
        const conv = await apiGet<AdminConversationResponse>(
          `/api/a/conversations/${conversationId}`,
        );
        setConversation(conv);
      } finally {
        setSending(false);
      }
    },
    [conversationId, sending, ingest],
  );

  const loadOlder = useCallback(async () => {
    if (!conversationId) return;
    const oldest = messages[0]?.seq;
    if (!oldest) return;
    const page = await apiGet<MessageHistoryResponse>(
      `/api/a/conversations/${conversationId}/messages?beforeSeq=${oldest}&limit=30`,
    );
    if (page.items.length === 0) return;
    setMessages((prev) => mergeMessages(page.items.slice().reverse(), prev));
  }, [conversationId, messages]);

  const toggleSound = useCallback((on: boolean) => {
    if (on) unlockAudio();
    savePrefs({ soundEnabled: on, soundPromptSeen: true });
  }, []);

  const soundEnabled = loadPrefs().soundEnabled;

  return useMemo(
    () => ({
      conversation,
      messages,
      loading,
      sending,
      sendText,
      sendImage,
      loadOlder,
      toggleSound,
      soundEnabled,
      canSend: conversation?.customerStatus === 'active',
    }),
    [
      conversation,
      messages,
      loading,
      sending,
      sendText,
      sendImage,
      loadOlder,
      toggleSound,
      soundEnabled,
    ],
  );
}
