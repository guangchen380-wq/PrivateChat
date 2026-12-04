import { Inject, Logger } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import {
  conversationJoinEventSchema,
  conversationViewingEventSchema,
  messageDeliveredEventSchema,
  messageReadEventSchema,
  type ReceiptAck,
} from '@privatechat/shared';
import type { Server, Socket } from 'socket.io';
import { APP_CONFIG } from '../config/config.module.js';
import type { AppConfig } from '../config/env.schema.js';
import { AdminSessionService } from '../admin-auth/admin-session.service.js';
import { ConversationService } from './conversation.service.js';
import { MessageService } from './message.service.js';
import { ADMIN_ROOM, RealtimeHub } from './realtime.hub.js';
import { cookieToken, expectedOrigin, handshakeMeta, handshakeOriginOk } from './socket-handshake.js';
import { parseSeq } from './seq.js';

@WebSocketGateway({ namespace: '/admin' })
export class AdminGateway implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect {
  private readonly logger = new Logger(AdminGateway.name);

  @WebSocketServer()
  private server!: Server;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly sessions: AdminSessionService,
    private readonly conversations: ConversationService,
    private readonly messages: MessageService,
    private readonly realtime: RealtimeHub,
  ) {}

  afterInit(server: Server): void {
    this.realtime.bindAdminServer(server);
  }

  async handleConnection(client: Socket): Promise<void> {
    if (!handshakeOriginOk(this.config, 'admin', client.request)) {
      this.logger.warn(
        `运营 Socket 拒绝：Origin=${client.handshake.headers.origin ?? '(无)'}，期望 ${expectedOrigin(this.config, 'admin')}`,
      );
      client.disconnect(true);
      return;
    }
    const token = cookieToken('admin', client.request);
    if (!token) {
      this.logger.warn('运营 Socket 拒绝：未携带登录 Cookie');
      client.disconnect(true);
      return;
    }
    const auth = await this.sessions.authenticate(token, 'full', handshakeMeta(client.request));
    if (!auth) {
      this.logger.warn('运营 Socket 拒绝：会话无效或未通过两步验证');
      client.disconnect(true);
      return;
    }
    void client.join(ADMIN_ROOM);
    this.realtime.setContext(client, {
      kind: 'admin',
      sessionId: auth.session.id,
      adminId: auth.admin.id,
      viewingConversationId: null,
      viewing: false,
      joinedConversations: new Set(),
    });
    client.emit('connection:ready', { ok: true });
  }

  handleDisconnect(client: Socket): void {
    this.realtime.removeSocket(client);
  }

  @SubscribeMessage('conversation:join')
  async onJoin(
    @ConnectedSocket() socket: Socket,
    @MessageBody() body: unknown,
  ): Promise<ReceiptAck> {
    const ctx = this.realtime.getContext(socket.id);
    if (!ctx || ctx.kind !== 'admin') return { ok: false, error: '未授权' };
    const parsed = conversationJoinEventSchema.safeParse(body);
    if (!parsed.success) return { ok: false, error: '参数无效' };
    try {
      await this.conversations.assertAdminConversation(parsed.data.conversationId);
      this.realtime.adminJoinConversation(socket, parsed.data.conversationId);
      return { ok: true };
    } catch {
      return { ok: false, error: '会话不存在' };
    }
  }

  @SubscribeMessage('conversation:viewing')
  onViewing(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown): ReceiptAck {
    const ctx = this.realtime.getContext(socket.id);
    if (!ctx || ctx.kind !== 'admin') return { ok: false, error: '未授权' };
    const parsed = conversationViewingEventSchema.safeParse(body);
    if (!parsed.success || !parsed.data.conversationId) return { ok: false, error: '参数无效' };
    if (!ctx.joinedConversations.has(parsed.data.conversationId)) {
      return { ok: false, error: '请先加入会话房间' };
    }
    this.realtime.setViewing(socket.id, parsed.data.viewing, parsed.data.conversationId);
    return { ok: true };
  }

  @SubscribeMessage('message:delivered')
  async onDelivered(
    @ConnectedSocket() socket: Socket,
    @MessageBody() body: unknown,
  ): Promise<ReceiptAck> {
    const ctx = this.realtime.getContext(socket.id);
    if (!ctx || ctx.kind !== 'admin') return { ok: false, error: '未授权' };
    const parsed = messageDeliveredEventSchema.safeParse(body);
    if (!parsed.success || !parsed.data.conversationId) return { ok: false, error: '参数无效' };
    if (!ctx.joinedConversations.has(parsed.data.conversationId)) {
      return { ok: false, error: '无权访问该会话' };
    }
    try {
      await this.messages.markDelivered(
        parsed.data.conversationId,
        'admin',
        parseSeq(parsed.data.seq),
      );
      return { ok: true };
    } catch (error) {
      this.logger.warn(error);
      return { ok: false, error: '处理失败' };
    }
  }

  @SubscribeMessage('message:read')
  async onRead(
    @ConnectedSocket() socket: Socket,
    @MessageBody() body: unknown,
  ): Promise<ReceiptAck> {
    const ctx = this.realtime.getContext(socket.id);
    if (!ctx || ctx.kind !== 'admin') return { ok: false, error: '未授权' };
    const parsed = messageReadEventSchema.safeParse(body);
    if (!parsed.success || !parsed.data.conversationId) return { ok: false, error: '参数无效' };
    if (!ctx.joinedConversations.has(parsed.data.conversationId)) {
      return { ok: false, error: '无权访问该会话' };
    }
    try {
      await this.messages.markRead(parsed.data.conversationId, 'admin', parseSeq(parsed.data.seq));
      return { ok: true };
    } catch (error) {
      this.logger.warn(error);
      return { ok: false, error: '处理失败' };
    }
  }
}
