import type { ChatMessage } from '@privatechat/shared';
import { io, type Socket } from 'socket.io-client';

export type SocketStatus = 'connecting' | 'connected' | 'disconnected';

export function connectAdminSocket(handlers: {
  onStatus: (status: SocketStatus) => void;
  onMessageNew: (msg: ChatMessage) => void;
  onUnreadUpdate: (payload: {
    conversationId: string;
    unreadCount: number;
    lastMessageAt: string | null;
  }) => void;
  onSessionRevoked?: () => void;
}): Socket {
  const socket = io('/admin', {
    path: '/socket.io',
    // 运营端多在大陆使用：仅 HTTP 长轮询，避免 WebSocket 假连或中途断流
    transports: ['polling'],
    withCredentials: true,
    reconnection: true,
  });

  handlers.onStatus('connecting');
  socket.on('connect', () => handlers.onStatus('connected'));
  socket.on('disconnect', () => handlers.onStatus('disconnected'));
  socket.on('connect_error', () => handlers.onStatus('disconnected'));
  socket.on('connection:ready', () => handlers.onStatus('connected'));
  socket.on('message:new', (msg: ChatMessage) => handlers.onMessageNew(msg));
  socket.on('session:revoked', () => handlers.onSessionRevoked?.());
  socket.on(
    'conversation:unread_update',
    (payload: { conversationId: string; unreadCount: number; lastMessageAt: string | null }) => {
      handlers.onUnreadUpdate(payload);
    },
  );

  return socket;
}

export function joinConversation(socket: Socket, conversationId: string): void {
  socket.emit('conversation:join', { conversationId });
}

export function emitViewing(socket: Socket, conversationId: string, viewing: boolean): void {
  socket.emit('conversation:viewing', { viewing, conversationId });
}

export function emitDelivered(socket: Socket, conversationId: string, seq: string): void {
  socket.emit('message:delivered', { conversationId, seq });
}

export function emitRead(socket: Socket, conversationId: string, seq: string): void {
  socket.emit('message:read', { conversationId, seq });
}
