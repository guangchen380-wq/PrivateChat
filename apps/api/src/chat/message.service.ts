import { HttpStatus, Injectable } from '@nestjs/common';
import {
  type ChatMessage,
  ErrorCode,
  type MessageHistoryResponse,
  type MessageSyncResponse,
  SYNC_PAGE_SIZE,
  type SendMessageRequest,
} from '@privatechat/shared';
import { AppException } from '../common/app-exception.js';
import { Clock } from '../common/clock.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { maxSeq, seqToString } from './seq.js';
import { toChatMessage, toCursors } from './message-mapper.js';
import { AttachmentService } from '../attachments/attachment.service.js';
import { RealtimeHub } from './realtime.hub.js';

export interface SendResult {
  message: ChatMessage;
  created: boolean;
  status: 200 | 201;
}

type RecipientSide = 'customer' | 'admin';

@Injectable()
export class MessageService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly realtime: RealtimeHub,
    private readonly attachments: AttachmentService,
  ) {}

  async sendText(
    conversationId: string,
    sender: { type: 'customer' } | { type: 'admin'; adminId: string; displayName: string },
    input: Extract<SendMessageRequest, { kind: 'text' }>,
  ): Promise<SendResult> {
    const existing = await this.prisma.message.findUnique({
      where: {
        conversationId_senderType_clientMessageId: {
          conversationId,
          senderType: sender.type,
          clientMessageId: input.clientMessageId,
        },
      },
      include: { senderAdmin: true },
    });
    if (existing) {
      return { message: toChatMessage(existing), created: false, status: 200 };
    }

    const now = this.clock.now();
    const recipient: RecipientSide = sender.type === 'customer' ? 'admin' : 'customer';
    const skipUnread = this.realtime.isRecipientViewing(conversationId, recipient);

    try {
      const row = await this.prisma.$transaction(async (tx) => {
        const updated = await tx.conversation.update({
          where: { id: conversationId },
          data: {
            lastSeq: { increment: 1 },
            lastMessageAt: now,
          },
        });
        const seq = updated.lastSeq;

        const unreadPatch = skipUnread
          ? this.unreadSkipPatch(sender.type, seq)
          : this.unreadIncrementPatch(sender.type);

        await tx.conversation.update({
          where: { id: conversationId },
          data: unreadPatch,
        });

        return tx.message.create({
          data: {
            conversationId,
            seq,
            senderType: sender.type,
            senderAdminId: sender.type === 'admin' ? sender.adminId : null,
            clientMessageId: input.clientMessageId,
            kind: 'text',
            textContent: input.text,
            createdAt: now,
          },
          include: { senderAdmin: true },
        });
      });

      const message = toChatMessage(row);
      this.afterPersist(message, sender.type, skipUnread);
      return { message, created: true, status: 201 };
    } catch (error) {
      if (this.isClientIdConflict(error)) {
        const again = await this.prisma.message.findUniqueOrThrow({
          where: {
            conversationId_senderType_clientMessageId: {
              conversationId,
              senderType: sender.type,
              clientMessageId: input.clientMessageId,
            },
          },
          include: { senderAdmin: true },
        });
        return { message: toChatMessage(again), created: false, status: 200 };
      }
      throw error;
    }
  }

  async sendImage(
    conversationId: string,
    sender: { type: 'customer' } | { type: 'admin'; adminId: string; displayName: string },
    input: Extract<SendMessageRequest, { kind: 'image' }>,
  ): Promise<SendResult> {
    const existing = await this.prisma.message.findUnique({
      where: {
        conversationId_senderType_clientMessageId: {
          conversationId,
          senderType: sender.type,
          clientMessageId: input.clientMessageId,
        },
      },
      include: { senderAdmin: true },
    });
    if (existing) {
      return { message: toChatMessage(existing), created: false, status: 200 };
    }

    const uploaderId =
      sender.type === 'admin'
        ? sender.adminId
        : (await this.prisma.conversation.findUniqueOrThrow({ where: { id: conversationId } }))
            .customerId;
    await this.attachments.assertPendingForSend({
      attachmentId: input.attachmentId,
      conversationId,
      uploaderType: sender.type,
      uploaderId,
    });

    const now = this.clock.now();
    const recipient: RecipientSide = sender.type === 'customer' ? 'admin' : 'customer';
    const skipUnread = this.realtime.isRecipientViewing(conversationId, recipient);

    try {
      const row = await this.prisma.$transaction(async (tx) => {
        const att = await tx.attachment.findUnique({ where: { id: input.attachmentId } });
        if (!att || att.conversationId !== conversationId || att.status !== 'pending') {
          throw new AppException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND);
        }

        const updated = await tx.conversation.update({
          where: { id: conversationId },
          data: { lastSeq: { increment: 1 }, lastMessageAt: now },
        });
        const seq = updated.lastSeq;
        const unreadPatch = skipUnread
          ? this.unreadSkipPatch(sender.type, seq)
          : this.unreadIncrementPatch(sender.type);
        await tx.conversation.update({ where: { id: conversationId }, data: unreadPatch });

        await tx.attachment.update({
          where: { id: input.attachmentId },
          data: { status: 'attached' },
        });

        return tx.message.create({
          data: {
            conversationId,
            seq,
            senderType: sender.type,
            senderAdminId: sender.type === 'admin' ? sender.adminId : null,
            clientMessageId: input.clientMessageId,
            kind: 'image',
            attachmentId: input.attachmentId,
            createdAt: now,
          },
          include: { senderAdmin: true },
        });
      });

      const message = toChatMessage(row);
      this.afterPersist(message, sender.type, skipUnread);
      return { message, created: true, status: 201 };
    } catch (error) {
      if (this.isClientIdConflict(error)) {
        const again = await this.prisma.message.findUniqueOrThrow({
          where: {
            conversationId_senderType_clientMessageId: {
              conversationId,
              senderType: sender.type,
              clientMessageId: input.clientMessageId,
            },
          },
          include: { senderAdmin: true },
        });
        return { message: toChatMessage(again), created: false, status: 200 };
      }
      throw error;
    }
  }

  async send(
    conversationId: string,
    sender: { type: 'customer' } | { type: 'admin'; adminId: string; displayName: string },
    input: SendMessageRequest,
  ): Promise<SendResult> {
    if (input.kind === 'text') return this.sendText(conversationId, sender, input);
    return this.sendImage(conversationId, sender, input);
  }

  async history(
    conversationId: string,
    beforeSeq: bigint | null,
    limit: number,
  ): Promise<MessageHistoryResponse> {
    const items = await this.prisma.message.findMany({
      where: {
        conversationId,
        ...(beforeSeq !== null ? { seq: { lt: beforeSeq } } : {}),
      },
      orderBy: { seq: 'desc' },
      take: limit + 1,
      include: { senderAdmin: true },
    });
    const page = items.slice(0, limit);
    const hasMore = items.length > limit;
    return {
      items: page.map(toChatMessage),
      nextBeforeSeq: hasMore && page.length > 0 ? seqToString(page[page.length - 1]!.seq) : null,
    };
  }

  async sync(
    conversationId: string,
    afterSeq: bigint,
    unreadField: 'admin' | 'customer',
  ): Promise<MessageSyncResponse> {
    const rows = await this.prisma.message.findMany({
      where: { conversationId, seq: { gt: afterSeq } },
      orderBy: { seq: 'asc' },
      take: SYNC_PAGE_SIZE + 1,
      include: { senderAdmin: true },
    });
    const page = rows.slice(0, SYNC_PAGE_SIZE);
    const conv = await this.prisma.conversation.findUniqueOrThrow({
      where: { id: conversationId },
    });
    return {
      items: page.map(toChatMessage),
      hasMore: rows.length > SYNC_PAGE_SIZE,
      lastSeq: seqToString(conv.lastSeq),
      unreadCount: unreadField === 'admin' ? conv.adminUnreadCount : conv.customerUnreadCount,
      cursors: toCursors(conv),
    };
  }

  /** 上报送达游标。side 为上报方身份。 */
  async markDelivered(
    conversationId: string,
    side: 'customer' | 'admin',
    seq: bigint,
  ): Promise<void> {
    const conv = await this.prisma.conversation.findUniqueOrThrow({
      where: { id: conversationId },
    });
    const field = side === 'customer' ? 'customerDeliveredSeq' : 'adminDeliveredSeq';
    const current = side === 'customer' ? conv.customerDeliveredSeq : conv.adminDeliveredSeq;
    if (seq <= current || seq > conv.lastSeq) return;

    const next = maxSeq(current, seq);
    await this.prisma.conversation.update({
      where: { id: conversationId },
      data: { [field]: next },
    });
    this.realtime.emitDelivered(conversationId, side, seqToString(next));
  }

  /** 上报已读游标，并重新计算未读数。 */
  async markRead(conversationId: string, side: 'customer' | 'admin', seq: bigint): Promise<void> {
    const conv = await this.prisma.conversation.findUniqueOrThrow({
      where: { id: conversationId },
    });
    const readField = side === 'customer' ? 'customerReadSeq' : 'adminReadSeq';
    const deliverField = side === 'customer' ? 'customerDeliveredSeq' : 'adminDeliveredSeq';
    const current = side === 'customer' ? conv.customerReadSeq : conv.adminReadSeq;
    if (seq <= current || seq > conv.lastSeq) return;

    const readNext = maxSeq(current, seq);
    const deliverNext = maxSeq(
      side === 'customer' ? conv.customerDeliveredSeq : conv.adminDeliveredSeq,
      readNext,
    );

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.conversation.update({
        where: { id: conversationId },
        data: {
          [readField]: readNext,
          [deliverField]: deliverNext,
        },
      });
      return this.recomputeUnread(tx, conversationId, side);
    });

    this.realtime.emitReadUpdate(conversationId, side, seqToString(readNext));
    this.realtime.emitUnreadUpdate(
      conversationId,
      side,
      side === 'admin' ? updated.adminUnreadCount : updated.customerUnreadCount,
      updated.lastMessageAt?.toISOString() ?? null,
    );
  }

  private async recomputeUnread(
    tx: Prisma.TransactionClient,
    conversationId: string,
    reader: 'customer' | 'admin',
  ) {
    const conv = await tx.conversation.findUniqueOrThrow({ where: { id: conversationId } });
    const incomingSender = reader === 'customer' ? 'admin' : 'customer';
    const readSeq = reader === 'customer' ? conv.customerReadSeq : conv.adminReadSeq;
    const unread = await tx.message.count({
      where: { conversationId, senderType: incomingSender, seq: { gt: readSeq } },
    });
    const unreadField = reader === 'customer' ? 'customerUnreadCount' : 'adminUnreadCount';
    return tx.conversation.update({
      where: { id: conversationId },
      data: { [unreadField]: unread },
    });
  }

  private unreadIncrementPatch(sender: 'customer' | 'admin'): Prisma.ConversationUpdateInput {
    if (sender === 'customer') return { adminUnreadCount: { increment: 1 } };
    return { customerUnreadCount: { increment: 1 } };
  }

  /** 接收方正在查看时：新消息直接视为已送达、已读，未读数保持 0。 */
  private unreadSkipPatch(
    sender: 'customer' | 'admin',
    seq: bigint,
  ): Prisma.ConversationUpdateInput {
    if (sender === 'customer') {
      return {
        adminDeliveredSeq: seq,
        adminReadSeq: seq,
        adminUnreadCount: 0,
      };
    }
    return {
      customerDeliveredSeq: seq,
      customerReadSeq: seq,
      customerUnreadCount: 0,
    };
  }

  private afterPersist(
    message: ChatMessage,
    sender: 'customer' | 'admin',
    skipUnread: boolean,
  ): void {
    this.realtime.emitMessageNew(message);
    if (skipUnread) {
      const recipient = sender === 'customer' ? 'admin' : 'customer';
      this.realtime.emitDelivered(message.conversationId, recipient, message.seq);
      this.realtime.emitReadUpdate(message.conversationId, recipient, message.seq);
      this.realtime.emitUnreadUpdate(message.conversationId, recipient, 0, message.createdAt);
      return;
    }
    void this.pushUnreadCounts(message.conversationId);
  }

  private async pushUnreadCounts(conversationId: string): Promise<void> {
    const conv = await this.prisma.conversation.findUniqueOrThrow({
      where: { id: conversationId },
    });
    const at = conv.lastMessageAt?.toISOString() ?? null;
    this.realtime.emitUnreadUpdate(conversationId, 'admin', conv.adminUnreadCount, at);
    this.realtime.emitUnreadUpdate(conversationId, 'customer', conv.customerUnreadCount, at);
  }

  private isClientIdConflict(error: unknown): boolean {
    return (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002' &&
      JSON.stringify(error.meta ?? {}).includes('client_message_id')
    );
  }
}
