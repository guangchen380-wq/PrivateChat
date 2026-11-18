import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  type AdminConversationResponse,
  type ChatMessage,
  conversationChangesQuerySchema,
  type ConversationChangesResponse,
  type MessageHistoryResponse,
  type MessageSyncResponse,
  messageHistoryQuerySchema,
  messageSyncQuerySchema,
  sendTextMessageRequestSchema,
  type UnreadSummaryResponse,
} from '@privatechat/shared';
import type { Response } from 'express';
import type { z } from 'zod';
import { AdminAuthGuard, CurrentAdmin } from '../admin-auth/admin-auth.guard.js';
import type { AdminAuth } from '../admin-auth/admin-session.service.js';
import { uuidParam } from '../common/uuid-param.js';
import { ZodPipe } from '../common/zod-body.pipe.js';
import { ConversationService } from './conversation.service.js';
import { MessageService } from './message.service.js';
import { parseSeq } from './seq.js';

@Controller('a')
@UseGuards(AdminAuthGuard)
export class AdminChatController {
  constructor(
    private readonly conversations: ConversationService,
    private readonly messages: MessageService,
  ) {}

  @Get('unread-summary')
  unreadSummary(): Promise<UnreadSummaryResponse> {
    return this.conversations.unreadSummary();
  }

  @Get('conversations/changes')
  changes(
    @Query(new ZodPipe(conversationChangesQuerySchema))
    query: z.output<typeof conversationChangesQuerySchema>,
  ): Promise<ConversationChangesResponse> {
    return this.conversations.changesSince(new Date(query.since));
  }

  @Get('conversations/:conversationId')
  detail(@Param('conversationId', uuidParam()) id: string): Promise<AdminConversationResponse> {
    return this.conversations.adminConversation(id);
  }

  @Get('conversations/:conversationId/messages')
  async history(
    @Param('conversationId', uuidParam()) conversationId: string,
    @Query(new ZodPipe(messageHistoryQuerySchema))
    query: z.output<typeof messageHistoryQuerySchema>,
  ): Promise<MessageHistoryResponse> {
    await this.conversations.assertAdminConversation(conversationId);
    const before = query.beforeSeq ? parseSeq(query.beforeSeq) : null;
    return this.messages.history(conversationId, before, query.limit);
  }

  @Get('conversations/:conversationId/sync')
  async sync(
    @Param('conversationId', uuidParam()) conversationId: string,
    @Query(new ZodPipe(messageSyncQuerySchema)) query: z.output<typeof messageSyncQuerySchema>,
  ): Promise<MessageSyncResponse> {
    await this.conversations.assertAdminConversation(conversationId);
    return this.messages.sync(conversationId, parseSeq(query.afterSeq), 'admin');
  }

  @Post('conversations/:conversationId/messages')
  @HttpCode(HttpStatus.OK)
  async send(
    @CurrentAdmin() auth: AdminAuth,
    @Param('conversationId', uuidParam()) conversationId: string,
    @Body(new ZodPipe(sendTextMessageRequestSchema))
    body: z.output<typeof sendTextMessageRequestSchema>,
    @Res({ passthrough: true }) res: Response,
  ): Promise<ChatMessage> {
    await this.conversations.assertCanAdminSend(conversationId);
    const { message, status } = await this.messages.sendText(
      conversationId,
      { type: 'admin', adminId: auth.admin.id, displayName: auth.admin.displayName },
      body,
    );
    res.status(status);
    return message;
  }
}
