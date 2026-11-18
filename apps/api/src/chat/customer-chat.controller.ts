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
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  type AttachmentUploadResponse,
  attachmentVariantQuerySchema,
  ErrorCode,
  IMAGE_MAX_BYTES,
  type ChatMessage,
  messageHistoryQuerySchema,
  messageSyncQuerySchema,
  type CustomerConversationResponse,
  type MessageHistoryResponse,
  type MessageSyncResponse,
  sendMessageRequestSchema,
} from '@privatechat/shared';
import type { Response } from 'express';
import type { z } from 'zod';
import {
  AllowDuringPasswordChange,
  CurrentCustomer,
  CustomerAuthGuard,
} from '../customer-auth/customer-auth.guard.js';
import type { CustomerAuth } from '../customer-auth/customer-session.service.js';
import { AppException } from '../common/app-exception.js';
import { uuidParam } from '../common/uuid-param.js';
import { ZodPipe } from '../common/zod-body.pipe.js';
import { AttachmentService } from '../attachments/attachment.service.js';
import { ConversationService } from './conversation.service.js';
import { MessageService } from './message.service.js';
import { parseSeq } from './seq.js';

@Controller('c')
@UseGuards(CustomerAuthGuard)
export class CustomerChatController {
  constructor(
    private readonly conversations: ConversationService,
    private readonly messages: MessageService,
    private readonly attachments: AttachmentService,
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
    @Body(new ZodPipe(sendMessageRequestSchema))
    body: z.output<typeof sendMessageRequestSchema>,
    @Res({ passthrough: true }) res: Response,
  ): Promise<ChatMessage> {
    const conv = await this.conversations.assertCustomerCanSend(auth.customer.id);
    const { message, status } = await this.messages.send(conv.id, { type: 'customer' }, body);
    res.status(status);
    return message;
  }

  @Post('attachments')
  @HttpCode(HttpStatus.CREATED)
  @AllowDuringPasswordChange()
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: IMAGE_MAX_BYTES } }))
  async upload(
    @CurrentCustomer() auth: CustomerAuth,
    @UploadedFile() file: Express.Multer.File | undefined,
  ): Promise<AttachmentUploadResponse> {
    const conv = await this.conversations.assertCustomerCanSend(auth.customer.id);
    if (!file?.buffer?.length) {
      throw new AppException(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED, {
        message: '缺少上传文件',
      });
    }
    return this.attachments.upload(
      conv.id,
      { type: 'customer', id: auth.customer.id },
      file.buffer,
    );
  }

  @Get('attachments/:id')
  @AllowDuringPasswordChange()
  async view(
    @CurrentCustomer() auth: CustomerAuth,
    @Param('id', uuidParam()) id: string,
    @Query(new ZodPipe(attachmentVariantQuerySchema))
    query: z.output<typeof attachmentVariantQuerySchema>,
    @Res() res: Response,
  ): Promise<void> {
    const { body, contentType } = await this.attachments.getContent(id, query.variant, {
      type: 'customer',
      customerId: auth.customer.id,
    });
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Type', contentType);
    res.send(body);
  }
}
