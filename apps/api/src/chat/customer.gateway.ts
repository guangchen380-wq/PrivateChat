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
  conversationViewingEventSchema,
  messageDeliveredEventSchema,
  messageReadEventSchema,
  type ReceiptAck,
} from '@privatechat/shared';
import type { Server, Socket } from 'socket.io';
import { APP_CONFIG } from '../config/config.module.js';
import type { AppConfig } from '../config/env.schema.js';
import { CustomerSessionService } from '../customer-auth/customer-session.service.js';
import { ConversationService } from './conversation.service.js';
import { MessageService } from './message.service.js';
import { CONV_ROOM, RealtimeHub } from './realtime.hub.js';
import { cookieToken, expectedOrigin, handshakeMeta, handshakeOriginOk } from './socket-handshake.js';
import { parseSeq } from './seq.js';

@WebSocketGateway({ namespace: '/customer' })
export class CustomerGateway implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect {
  private readonly logger = new Logger(CustomerGateway.name);

  @WebSocketServer()
  private server!: Server;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly sessions: CustomerSessionService,
    private readonly conversations: ConversationService,
    private readonly messages: MessageService,
    private readonly realtime: RealtimeHub,
  ) {}

  afterInit(server: Server): void {
    this.realtime.bindCustomerServer(server);
  }

  async handleConnection(client: Socket): Promise<void> {
    if (!handshakeOriginOk(this.config, 'customer', client.request)) {
      this.logger.warn(
        `客户 Socket 拒绝：Origin=${client.handshake.headers.origin ?? '(无)'}，期望 ${expectedOrigin(this.config, 'customer')}`,
      );
      client.disconnect(true);
      return;
    }
    const token = cookieToken('customer', client.request);
    if (!token) {
      this.logger.warn('客户 Socket 拒绝：未携带登录 Cookie');
      client.disconnect(true);
      return;
    }
    const meta = handshakeMeta(client.request);
    const auth = await this.sessions.authenticate(token, meta);
    if (!auth) {
      this.logger.warn('客户 Socket 拒绝：会话无效或已过期');
      client.disconnect(true);
      return;
    }
    const { conv } = await this.conversations.requireCustomerConversation(auth.customer.id);
    void client.join(CONV_ROOM(conv.id));
    this.realtime.setContext(client, {
      kind: 'customer',
      sessionId: auth.session.id,
      customerId: auth.customer.id,
      conversationId: conv.id,
      viewing: false,
    });
    client.emit('connection:ready', { ok: true });
  }

  handleDisconnect(client: Socket): void {
    this.realtime.removeSocket(client);
  }

  @SubscribeMessage('conversation:viewing')
  onViewing(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown): ReceiptAck {
    const parsed = conversationViewingEventSchema.safeParse(body);
    if (!parsed.success) return { ok: false, error: '参数无效' };
    this.realtime.setViewing(socket.id, parsed.data.viewing);
    return { ok: true };
  }

  @SubscribeMessage('message:delivered')
  async onDelivered(
    @ConnectedSocket() socket: Socket,
    @MessageBody() body: unknown,
  ): Promise<ReceiptAck> {
    const ctx = this.realtime.getContext(socket.id);
    if (!ctx || ctx.kind !== 'customer') return { ok: false, error: '未授权' };
    const parsed = messageDeliveredEventSchema.safeParse(body);
    if (!parsed.success) return { ok: false, error: '参数无效' };
    try {
      await this.messages.markDelivered(ctx.conversationId, 'customer', parseSeq(parsed.data.seq));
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
    if (!ctx || ctx.kind !== 'customer') return { ok: false, error: '未授权' };
    const parsed = messageReadEventSchema.safeParse(body);
    if (!parsed.success) return { ok: false, error: '参数无效' };
    try {
      await this.messages.markRead(ctx.conversationId, 'customer', parseSeq(parsed.data.seq));
      return { ok: true };
    } catch (error) {
      this.logger.warn(error);
      return { ok: false, error: '处理失败' };
    }
  }
}
