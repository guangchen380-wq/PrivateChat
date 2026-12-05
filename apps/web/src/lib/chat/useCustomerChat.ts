import type {
  ChatMessage,
  ChatSide,
  ConversationCursors,
  CustomerConversationResponse,
  MessageHistoryResponse,
  MessageSyncResponse,
} from '@privatechat/shared';
import { CHAT_HTTP_SYNC_INTERVAL_MS } from '@privatechat/shared';
import { prepareImageForUpload } from '../prepare-image-upload.js';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiGet, apiPost, apiUpload } from '../api.js';
import { loadPrefs, savePrefs } from '../prefs.js';
import { syncUnreadAppBadge } from '../app-badge.js';
import { notifyIncomingChatMessage } from '../browser-notify.js';
import { playMessagePing, unlockAudio } from '../notify-sound.js';
import {
  connectCustomerSocket,
  emitDelivered,
  emitRead,
  emitViewing,
  type SocketStatus,
} from './customer-socket.js';
import type { Socket } from 'socket.io-client';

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

function patchAdminCursors(
  cursors: ConversationCursors,
  patch: Partial<Pick<ConversationCursors, 'adminDeliveredSeq' | 'adminReadSeq'>>,
): ConversationCursors {
  return {
    ...cursors,
    adminDeliveredSeq: patch.adminDeliveredSeq
      ? maxSeqString(cursors.adminDeliveredSeq, patch.adminDeliveredSeq)
      : cursors.adminDeliveredSeq,
    adminReadSeq: patch.adminReadSeq
      ? maxSeqString(cursors.adminReadSeq, patch.adminReadSeq)
      : cursors.adminReadSeq,
  };
}

export function useCustomerChat(enabled: boolean, onAuthLost?: () => void) {
  const [conversation, setConversation] = useState<CustomerConversationResponse | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [socketStatus, setSocketStatus] = useState<SocketStatus>('disconnected');
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const socketRef = useRef<Socket | null>(null);
  const messagesRef = useRef<ChatMessage[]>([]);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  const unreadCount = conversation?.unreadCount ?? 0;

  const applyConversation = useCallback((conv: CustomerConversationResponse) => {
    setConversation(conv);
  }, []);

  const ingest = useCallback((items: ChatMessage[]) => {
    setMessages((prev) => mergeMessages(prev, items));
  }, []);

  const loadInitial = useCallback(async () => {
    setLoading(true);
    try {
      const conv = await apiGet<CustomerConversationResponse>('/api/c/conversation');
      applyConversation(conv);
      const history = await apiGet<MessageHistoryResponse>('/api/c/messages?limit=30');
      setMessages(history.items.slice().reverse());
    } finally {
      setLoading(false);
    }
  }, [applyConversation]);

  const alertIncomingAdmin = useCallback((msg: ChatMessage) => {
    if (msg.senderType !== 'admin') return;
    const prefs = loadPrefs();
    const visible = document.visibilityState === 'visible';
    if (visible && prefs.soundEnabled) playMessagePing();
    notifyIncomingChatMessage(msg, {
      title: 'PrivateChat',
      notifyEnabled: prefs.notifyEnabled,
      soundEnabled: prefs.soundEnabled,
      incomingFrom: 'admin',
    });
  }, []);

  const notifyIncomingAdmin = useCallback(
    (msg: ChatMessage, known: Set<string>) => {
      if (known.has(msg.seq)) return;
      alertIncomingAdmin(msg);
    },
    [alertIncomingAdmin],
  );

  const syncAfter = useCallback(
    async (afterSeq: string) => {
      const known = new Set(messagesRef.current.map((m) => m.seq));
      const data = await apiGet<MessageSyncResponse>(`/api/c/sync?afterSeq=${afterSeq}`);
      for (const msg of data.items) notifyIncomingAdmin(msg, known);
      ingest(data.items);
      setConversation((prev) =>
        prev
          ? {
              ...prev,
              lastSeq: data.lastSeq,
              unreadCount: data.unreadCount,
              cursors: data.cursors,
            }
          : null,
      );
    },
    [ingest, notifyIncomingAdmin],
  );

  useEffect(() => {
    if (!enabled) return;
    if (loadPrefs().soundEnabled) unlockAudio();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 进入聊天页时拉取会话与历史
    void loadInitial();
  }, [enabled, loadInitial]);

  useEffect(() => {
    if (!enabled) return;
    const socket = connectCustomerSocket({
      onStatus: setSocketStatus,
      onSessionRevoked: () => onAuthLost?.(),
      onMessageNew: (msg) => {
        ingest([msg]);
        if (msg.senderType === 'admin') alertIncomingAdmin(msg);
        void (async () => {
          const conv = await apiGet<CustomerConversationResponse>('/api/c/conversation');
          applyConversation(conv);
          emitDelivered(socket, msg.seq);
          if (document.visibilityState === 'visible') {
            emitViewing(socket, true);
            emitRead(socket, msg.seq);
          }
        })();
      },
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      const last = messagesRef.current.at(-1)?.seq ?? '0';
      void syncAfter(last);
    });

    socket.on('message:status', (payload: { deliveredSeq: string; side: ChatSide }) => {
      if (payload.side !== 'admin') return;
      setConversation((prev) =>
        prev
          ? {
              ...prev,
              cursors: patchAdminCursors(prev.cursors, { adminDeliveredSeq: payload.deliveredSeq }),
            }
          : prev,
      );
    });

    socket.on(
      'message:read_update',
      (payload: { readSeq: string; side: ChatSide; conversationId: string }) => {
        if (payload.side !== 'admin') return;
        setConversation((prev) =>
          prev
            ? {
                ...prev,
                cursors: patchAdminCursors(prev.cursors, { adminReadSeq: payload.readSeq }),
              }
            : prev,
        );
      },
    );

    socket.on(
      'conversation:unread_update',
      (payload: { unreadCount: number; lastMessageAt: string | null }) => {
        setConversation((prev) =>
          prev
            ? {
                ...prev,
                unreadCount: payload.unreadCount,
                lastMessageAt: payload.lastMessageAt,
              }
            : prev,
        );
      },
    );

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [enabled, ingest, applyConversation, onAuthLost, syncAfter, alertIncomingAdmin]);

  useEffect(() => {
    const socket = socketRef.current;
    if (!enabled || !socket) return;

    const onVis = () => {
      const visible = document.visibilityState === 'visible';
      emitViewing(socket, visible);
      if (visible) {
        const last = messagesRef.current.at(-1)?.seq;
        if (last) emitRead(socket, last);
      }
    };
    document.addEventListener('visibilitychange', onVis);
    onVis();
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [enabled, socketStatus]);

  useEffect(() => {
    document.title = unreadCount > 0 ? `(${unreadCount}) PrivateChat` : 'PrivateChat';
    syncUnreadAppBadge(unreadCount);
  }, [unreadCount]);

  /** 定时 HTTP 同步，Socket 不可用或假连接时仍能在一轮间隔内看到新消息。 */
  useEffect(() => {
    if (!enabled) return;
    const tick = () => {
      const last = messagesRef.current.at(-1)?.seq ?? '0';
      void syncAfter(last).catch(() => undefined);
    };
    const id = setInterval(tick, CHAT_HTTP_SYNC_INTERVAL_MS);
    tick();
    const onWake = () => tick();
    window.addEventListener('focus', onWake);
    document.addEventListener('visibilitychange', onWake);
    return () => {
      clearInterval(id);
      window.removeEventListener('focus', onWake);
      document.removeEventListener('visibilitychange', onWake);
    };
  }, [enabled, syncAfter]);

  const sendText = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed || sending) return;
      setSending(true);
      try {
        const msg = await apiPost<ChatMessage>('/api/c/messages', {
          clientMessageId: crypto.randomUUID(),
          kind: 'text',
          text: trimmed,
        });
        ingest([msg]);
        const conv = await apiGet<CustomerConversationResponse>('/api/c/conversation');
        applyConversation(conv);
      } finally {
        setSending(false);
      }
    },
    [sending, ingest, applyConversation],
  );

  const sendImage = useCallback(
    async (file: File) => {
      if (sending) return;
      setSending(true);
      try {
        const prepared = await prepareImageForUpload(file);
        const { attachmentId } = await apiUpload<{ attachmentId: string }>(
          '/api/c/attachments',
          prepared,
        );
        const msg = await apiPost<ChatMessage>('/api/c/messages', {
          clientMessageId: crypto.randomUUID(),
          kind: 'image',
          attachmentId,
        });
        ingest([msg]);
        const conv = await apiGet<CustomerConversationResponse>('/api/c/conversation');
        applyConversation(conv);
      } finally {
        setSending(false);
      }
    },
    [sending, ingest, applyConversation],
  );

  const loadOlder = useCallback(async () => {
    const oldest = messages[0]?.seq;
    if (!oldest) return;
    const page = await apiGet<MessageHistoryResponse>(
      `/api/c/messages?beforeSeq=${oldest}&limit=30`,
    );
    if (page.items.length === 0) return;
    setMessages((prev) => mergeMessages(page.items.slice().reverse(), prev));
  }, [messages]);

  const toggleSound = useCallback((on: boolean) => {
    if (on) unlockAudio();
    savePrefs({ soundEnabled: on, soundPromptSeen: true });
  }, []);

  const [soundEnabled, setSoundEnabled] = useState(() => loadPrefs().soundEnabled);

  return useMemo(
    () => ({
      conversation,
      messages,
      socketStatus,
      loading,
      sending,
      unreadCount,
      sendText,
      sendImage,
      loadOlder,
      toggleSound: (on: boolean) => {
        toggleSound(on);
        setSoundEnabled(on);
      },
      soundEnabled,
    }),
    [
      conversation,
      messages,
      socketStatus,
      loading,
      sending,
      unreadCount,
      sendText,
      sendImage,
      loadOlder,
      toggleSound,
      soundEnabled,
    ],
  );
}
