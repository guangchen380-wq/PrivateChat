import { Injectable } from '@nestjs/common';
import type { ChatMessage, ChatSide, SessionRevokeReasonSocket } from '@privatechat/shared';
import type { Server, Socket } from 'socket.io';
import type { SessionRevokeReason } from '../generated/prisma/client.js';

export const CONV_ROOM = (conversationId: string) => `conv:${conversationId}`;
export const ADMIN_ROOM = 'admin';

export interface CustomerSocketCtx {
  kind: 'customer';
  sessionId: string;
  customerId: string;
  conversationId: string;
  viewing: boolean;
}

export interface AdminSocketCtx {
  kind: 'admin';
  sessionId: string;
  adminId: string;
  viewingConversationId: string | null;
  viewing: boolean;
  joinedConversations: Set<string>;
}

export type SocketCtx = CustomerSocketCtx | AdminSocketCtx;

function revokeReasonToSocket(reason: SessionRevokeReason): SessionRevokeReasonSocket {
  return reason;
}

/**
 * 集中管理 Socket.IO 连接：按会话房间推送消息，并在撤销登录态时主动断开。
 * 查看状态保存在内存中，用于 MSG-09（正在查看时不增加未读数）。
 */
@Injectable()
export class RealtimeHub {
  private customerServer: Server | null = null;
  private adminServer: Server | null = null;
  private readonly contexts = new Map<string, SocketCtx>();
  /** 避免仅依赖 server 引用时无法主动断开（例如测试中 afterInit 顺序差异）。 */
  private readonly customerClients = new Map<string, Socket>();
  private readonly adminClients = new Map<string, Socket>();
  /** Socket 断开时，运营者通过 HTTP 声明正在查看的会话。 */
  private readonly adminHttpViewing = new Map<string, string>();

  bindCustomerServer(server: Server): void {
    this.customerServer = server;
  }

  bindAdminServer(server: Server): void {
    this.adminServer = server;
  }

  setContext(socket: Socket, ctx: SocketCtx): void {
    this.contexts.set(socket.id, ctx);
    if (ctx.kind === 'customer') this.customerClients.set(socket.id, socket);
    else this.adminClients.set(socket.id, socket);
  }

  getContext(socketId: string): SocketCtx | undefined {
    return this.contexts.get(socketId);
  }

  removeSocket(socket: Socket): void {
    this.contexts.delete(socket.id);
    this.customerClients.delete(socket.id);
    this.adminClients.delete(socket.id);
  }

  /** E2E：清掉跨用例遗留的 Socket，避免污染下一用例握手。 */
  disconnectAllForTest(): void {
    for (const socket of [
      ...this.customerClients.values(),
      ...this.adminClients.values(),
      ...(this.customerServer?.sockets?.sockets?.values() ?? []),
      ...(this.adminServer?.sockets?.sockets?.values() ?? []),
    ]) {
      socket.disconnect(true);
    }
    this.contexts.clear();
    this.customerClients.clear();
    this.adminClients.clear();
  }

  setViewing(socketId: string, viewing: boolean, conversationId?: string): void {
    const ctx = this.contexts.get(socketId);
    if (!ctx) return;
    if (ctx.kind === 'customer') {
      ctx.viewing = viewing;
      return;
    }
    ctx.viewing = viewing;
    if (conversationId) ctx.viewingConversationId = viewing ? conversationId : null;
  }

  adminJoinConversation(socket: Socket, conversationId: string): void {
    const ctx = this.contexts.get(socket.id);
    if (!ctx || ctx.kind !== 'admin') return;
    ctx.joinedConversations.add(conversationId);
    void socket.join(CONV_ROOM(conversationId));
  }

  setAdminHttpViewing(adminId: string, conversationId: string | null): void {
    if (conversationId) this.adminHttpViewing.set(adminId, conversationId);
    else this.adminHttpViewing.delete(adminId);
  }

  isRecipientViewing(conversationId: string, recipient: ChatSide): boolean {
    if (recipient === 'admin') {
      for (const convId of this.adminHttpViewing.values()) {
        if (convId === conversationId) return true;
      }
    }
    for (const ctx of this.contexts.values()) {
      if (recipient === 'customer' && ctx.kind === 'customer') {
        if (ctx.conversationId === conversationId && ctx.viewing) return true;
      }
      if (recipient === 'admin' && ctx.kind === 'admin') {
        if (ctx.viewing && ctx.viewingConversationId === conversationId) return true;
      }
    }
    return false;
  }

  emitMessageNew(message: ChatMessage): void {
    const room = CONV_ROOM(message.conversationId);
    this.customerServer?.to(room).emit('message:new', message);
    this.adminServer?.to(room).emit('message:new', message);
  }

  emitDelivered(conversationId: string, side: ChatSide, deliveredSeq: string): void {
    const payload = { conversationId, deliveredSeq, side };
    this.toConversation(conversationId, 'message:status', payload);
  }

  emitReadUpdate(conversationId: string, side: ChatSide, readSeq: string): void {
    const payload = { conversationId, readSeq, side };
    this.toConversation(conversationId, 'message:read_update', payload);
  }

  emitUnreadUpdate(
    conversationId: string,
    side: ChatSide,
    unreadCount: number,
    lastMessageAt: string | null,
  ): void {
    const payload = { conversationId, unreadCount, lastMessageAt };
    if (side === 'customer') {
      this.customerServer
        ?.to(CONV_ROOM(conversationId))
        .emit('conversation:unread_update', payload);
      return;
    }
    this.adminServer?.to(ADMIN_ROOM).emit('conversation:unread_update', payload);
    this.adminServer?.to(CONV_ROOM(conversationId)).emit('conversation:unread_update', payload);
  }

  disconnectCustomerBySession(sessionId: string, reason: SessionRevokeReason): void {
    this.disconnectCustomerSockets((ctx) => ctx.sessionId === sessionId, reason);
  }

  disconnectCustomerByCustomerId(
    customerId: string,
    reason: SessionRevokeReason,
    exceptSessionId?: string,
  ): void {
    this.disconnectCustomerSockets(
      (ctx) => ctx.customerId === customerId && ctx.sessionId !== exceptSessionId,
      reason,
    );
  }

  private disconnectCustomerSockets(
    match: (ctx: CustomerSocketCtx) => boolean,
    reason: SessionRevokeReason,
  ): void {
    const server = this.customerServer;
    if (!server?.sockets?.sockets) return;
    const payload = { reason: revokeReasonToSocket(reason) };
    for (const [socketId, ctx] of [...this.contexts]) {
      if (ctx.kind !== 'customer' || !match(ctx)) continue;
      const socket = this.customerClients.get(socketId) ?? server.sockets.sockets.get(socketId);
      if (!socket) {
        this.contexts.delete(socketId);
        continue;
      }
      try {
        socket.emit('session:revoked', payload);
        socket.disconnect(true);
      } catch {
        /* 会话已撤销；Socket 断开失败不应影响 HTTP 响应 */
      }
      this.contexts.delete(socketId);
      this.customerClients.delete(socketId);
    }
  }

  disconnectAdminSession(sessionId: string, reason: SessionRevokeReason): void {
    this.disconnectAdminSockets((ctx) => ctx.sessionId === sessionId, reason);
  }

  disconnectAdminByUserId(
    adminUserId: string,
    reason: SessionRevokeReason,
    exceptSessionId?: string,
  ): void {
    this.disconnectAdminSockets(
      (ctx) => ctx.adminId === adminUserId && ctx.sessionId !== exceptSessionId,
      reason,
    );
  }

  private disconnectAdminSockets(
    match: (ctx: AdminSocketCtx) => boolean,
    reason: SessionRevokeReason,
  ): void {
    const server = this.adminServer;
    if (!server?.sockets?.sockets && this.adminClients.size === 0) return;
    const payload = { reason: revokeReasonToSocket(reason) };
    for (const [socketId, ctx] of [...this.contexts]) {
      if (ctx.kind !== 'admin' || !match(ctx)) continue;
      const socket = this.adminClients.get(socketId) ?? server?.sockets.sockets.get(socketId);
      if (!socket) {
        this.contexts.delete(socketId);
        continue;
      }
      try {
        socket.emit('session:revoked', payload);
        socket.disconnect(true);
      } catch {
        /* 同上 */
      }
      this.contexts.delete(socketId);
      this.adminClients.delete(socketId);
    }
  }

  private toConversation<T extends string>(
    conversationId: string,
    event: T,
    payload: unknown,
  ): void {
    const room = CONV_ROOM(conversationId);
    this.customerServer?.to(room).emit(event, payload);
    this.adminServer?.to(room).emit(event, payload);
  }
}
