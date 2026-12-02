import type { ChatMessage } from '@privatechat/shared';
import { io, type Socket } from 'socket.io-client';

export type SocketStatus = 'connecting' | 'connected' | 'disconnected';

export function connectCustomerSocket(handlers: {
  onMessageNew: (msg: ChatMessage) => void;
  onStatus: (status: SocketStatus) => void;
  onSessionRevoked?: () => void;
}): Socket {
  const socket = io('/customer', {
    path: '/socket.io',
    // 先 polling 再升级 WebSocket，跨境网络更稳（NET-04）
    transports: ['polling', 'websocket'],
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

  return socket;
}

export function emitViewing(socket: Socket, viewing: boolean): void {
  socket.emit('conversation:viewing', { viewing });
}

export function emitDelivered(socket: Socket, seq: string): void {
  socket.emit('message:delivered', { seq });
}

export function emitRead(socket: Socket, seq: string): void {
  socket.emit('message:read', { seq });
}
