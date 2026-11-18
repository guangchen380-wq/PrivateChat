import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  type ChatMessage,
  messageHistoryQuerySchema,
  messageSyncQuerySchema,
  type CustomerConversationResponse,
  type MessageHistoryResponse,
  type MessageSyncResponse,
  sendTextMessageRequestSchema,
} from '@privatechat/shared';
import type { Response } from 'express';
import type { z } from 'zod';
import {
  AllowDuringPasswordChange,
  CurrentCustomer,
  CustomerAuthGuard,
} from '../customer-auth/customer-auth.guard.js';
import type { CustomerAuth } from '../customer-auth/customer-session.service.js';
import { ZodPipe } from '../common/zod-body.pipe.js';
import { ConversationService } from './conversation.service.js';
import { MessageService } from './message.service.js';
import { parseSeq } from './seq.js';

@Controller('c')
@UseGuards(CustomerAuthGuard)
export class CustomerChatController {
  constructor(
    private readonly conversations: ConversationService,
    private readonly messages: MessageService,
  ) {}

  @Get('conversation')
  @AllowDuringPasswordChange()
  conversation(@CurrentCustomer() auth: CustomerAuth): Promise<CustomerConversationResponse> {
    return this.conversations.customerConversation(auth.customer.id);
  }

  @Get('messages')
  @AllowDuringPasswordChange()
  async history(
    @CurrentCustomer() auth: CustomerAuth,
    @Query(new ZodPipe(messageHistoryQuerySchema))
    query: z.output<typeof messageHistoryQuerySchema>,
  ): Promise<MessageHistoryResponse> {
    const { conv } = await this.conversations.requireCustomerConversation(auth.customer.id);
    const before = query.beforeSeq ? parseSeq(query.beforeSeq) : null;
    return this.messages.history(conv.id, before, query.limit);
  }

  @Get('sync')
  @AllowDuringPasswordChange()
  async sync(
    @CurrentCustomer() auth: CustomerAuth,
    @Query(new ZodPipe(messageSyncQuerySchema)) query: z.output<typeof messageSyncQuerySchema>,
  ): Promise<MessageSyncResponse> {
    const { conv } = await this.conversations.requireCustomerConversation(auth.customer.id);
    return this.messages.sync(conv.id, parseSeq(query.afterSeq), 'customer');
  }

  @Post('messages')
  @HttpCode(HttpStatus.OK)
  @AllowDuringPasswordChange()
  async send(
    @CurrentCustomer() auth: CustomerAuth,
    @Body(new ZodPipe(sendTextMessageRequestSchema))
    body: z.output<typeof sendTextMessageRequestSchema>,
    @Res({ passthrough: true }) res: Response,
  ): Promise<ChatMessage> {
    const conv = await this.conversations.assertCustomerCanSend(auth.customer.id);
    const { message, status } = await this.messages.sendText(conv.id, { type: 'customer' }, body);
    res.status(status);
    return message;
  }
}
