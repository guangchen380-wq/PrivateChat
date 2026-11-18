import { HttpStatus, Injectable } from '@nestjs/common';
import {
  type AdminConversationResponse,
  type ConversationChangeItem,
  type ConversationChangesResponse,
  type CustomerConversationResponse,
  ErrorCode,
  type UnreadSummaryResponse,
} from '@privatechat/shared';
import { AppException } from '../common/app-exception.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { seqToString } from './seq.js';
import { toCursors } from './message-mapper.js';

@Injectable()
export class ConversationService {
  constructor(private readonly prisma: PrismaService) {}

  async requireCustomerConversation(customerId: string) {
    const conv = await this.prisma.conversation.findUnique({
      where: { customerId },
      include: {
        customer: true,
        messages: { take: 0 },
      },
    });
    if (!conv) throw new AppException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND);
    const displayName =
      (
        await this.prisma.adminUser.findFirst({
          orderBy: { createdAt: 'asc' },
          select: { displayName: true },
        })
      )?.displayName ?? '服务号';
    return { conv, displayName };
  }

  async customerConversation(customerId: string): Promise<CustomerConversationResponse> {
    const { conv, displayName } = await this.requireCustomerConversation(customerId);
    return {
      conversationId: conv.id,
      displayName,
      lastSeq: seqToString(conv.lastSeq),
      unreadCount: conv.customerUnreadCount,
      cursors: toCursors(conv),
      lastMessageAt: conv.lastMessageAt?.toISOString() ?? null,
    };
  }

  async adminConversation(conversationId: string): Promise<AdminConversationResponse> {
    const conv = await this.requireAdminConversation(conversationId);
    const displayName =
      (
        await this.prisma.adminUser.findFirst({
          orderBy: { createdAt: 'asc' },
          select: { displayName: true },
        })
      )?.displayName ?? '服务号';
    return {
      conversationId: conv.id,
      customerId: conv.customerId,
      customerLoginCode: conv.customer.loginCode,
      customerNickname: conv.customer.nickname,
      customerStatus: conv.customer.status,
      displayName,
      lastSeq: seqToString(conv.lastSeq),
      unreadCount: conv.adminUnreadCount,
      cursors: toCursors(conv),
      lastMessageAt: conv.lastMessageAt?.toISOString() ?? null,
    };
  }

  async assertAdminConversation(conversationId: string) {
    return this.requireAdminConversation(conversationId);
  }

  async assertCanAdminSend(conversationId: string) {
    const conv = await this.requireAdminConversation(conversationId);
    if (conv.customer.status === 'deleted') {
      throw new AppException(HttpStatus.CONFLICT, ErrorCode.ACCOUNT_DELETED);
    }
    if (conv.customer.status === 'disabled') {
      throw new AppException(HttpStatus.FORBIDDEN, ErrorCode.ACCOUNT_DISABLED);
    }
    return conv;
  }

  async assertCustomerCanSend(customerId: string) {
    const { conv } = await this.requireCustomerConversation(customerId);
    if (conv.customer.status !== 'active') {
      throw new AppException(HttpStatus.FORBIDDEN, ErrorCode.ACCOUNT_DISABLED);
    }
    return conv;
  }

  async changesSince(since: Date): Promise<ConversationChangesResponse> {
    const rows = await this.prisma.conversation.findMany({
      where: {
        OR: [{ lastMessageAt: { gt: since } }, { updatedAt: { gt: since } }],
      },
      orderBy: { lastMessageAt: { sort: 'desc', nulls: 'last' } },
      include: { customer: true },
    });
    const items: ConversationChangeItem[] = rows.map((c) => ({
      conversationId: c.id,
      customerId: c.customerId,
      lastMessageAt: c.lastMessageAt?.toISOString() ?? null,
      lastSeq: seqToString(c.lastSeq),
      unreadCount: c.adminUnreadCount,
    }));
    return { items };
  }

  async unreadSummary(): Promise<UnreadSummaryResponse> {
    const agg = await this.prisma.conversation.aggregate({ _sum: { adminUnreadCount: true } });
    return { totalUnread: agg._sum.adminUnreadCount ?? 0 };
  }

  private async requireAdminConversation(conversationId: string) {
    const conv = await this.prisma.conversation.findUnique({
      where: { id: conversationId },
      include: { customer: true },
    });
    if (!conv) throw new AppException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND);
    return conv;
  }
}
