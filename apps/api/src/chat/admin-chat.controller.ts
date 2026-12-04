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
  type AdminConversationResponse,
  type AttachmentUploadResponse,
  adminConversationViewingSchema,
  adminReceiptSeqSchema,
  attachmentVariantQuerySchema,
  ErrorCode,
  IMAGE_MAX_BYTES,
  type ChatMessage,
  conversationChangesQuerySchema,
  type ConversationChangesResponse,
  type MessageHistoryResponse,
  type MessageSyncResponse,
  messageHistoryQuerySchema,
  messageSyncQuerySchema,
  sendMessageRequestSchema,
  type UnreadSummaryResponse,
} from '@privatechat/shared';
import type { Response } from 'express';
import type { z } from 'zod';
import { AdminAuthGuard, CurrentAdmin } from '../admin-auth/admin-auth.guard.js';
import type { AdminAuth } from '../admin-auth/admin-session.service.js';
import { AppException } from '../common/app-exception.js';
import { uuidParam } from '../common/uuid-param.js';
import { ZodPipe } from '../common/zod-body.pipe.js';
import { AttachmentService } from '../attachments/attachment.service.js';
import { ConversationService } from './conversation.service.js';
import { MessageService } from './message.service.js';
import { RealtimeHub } from './realtime.hub.js';
import { parseSeq } from './seq.js';

@Controller('a')
@UseGuards(AdminAuthGuard)
export class AdminChatController {
  constructor(
    private readonly conversations: ConversationService,
    private readonly messages: MessageService,
    private readonly attachments: AttachmentService,
    private readonly realtime: RealtimeHub,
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

  @Post('conversations/:conversationId/viewing')
  @HttpCode(HttpStatus.NO_CONTENT)
  async viewing(
    @CurrentAdmin() auth: AdminAuth,
    @Param('conversationId', uuidParam()) conversationId: string,
    @Body(new ZodPipe(adminConversationViewingSchema))
    body: z.output<typeof adminConversationViewingSchema>,
  ): Promise<void> {
    await this.conversations.assertAdminConversation(conversationId);
    this.realtime.setAdminHttpViewing(
      auth.admin.id,
      body.viewing ? conversationId : null,
    );
  }

  @Post('conversations/:conversationId/read')
  @HttpCode(HttpStatus.NO_CONTENT)
  async read(
    @Param('conversationId', uuidParam()) conversationId: string,
    @Body(new ZodPipe(adminReceiptSeqSchema)) body: z.output<typeof adminReceiptSeqSchema>,
  ): Promise<void> {
    await this.conversations.assertAdminConversation(conversationId);
    await this.messages.markRead(conversationId, 'admin', parseSeq(body.seq));
  }

  @Post('conversations/:conversationId/messages')
  @HttpCode(HttpStatus.OK)
  async send(
    @CurrentAdmin() auth: AdminAuth,
    @Param('conversationId', uuidParam()) conversationId: string,
    @Body(new ZodPipe(sendMessageRequestSchema))
    body: z.output<typeof sendMessageRequestSchema>,
    @Res({ passthrough: true }) res: Response,
  ): Promise<ChatMessage> {
    await this.conversations.assertCanAdminSend(conversationId);
    const { message, status } = await this.messages.send(
      conversationId,
      { type: 'admin', adminId: auth.admin.id, displayName: auth.admin.displayName },
      body,
    );
    res.status(status);
    return message;
  }

  @Post('conversations/:conversationId/attachments')
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: IMAGE_MAX_BYTES } }))
  async upload(
    @CurrentAdmin() auth: AdminAuth,
    @Param('conversationId', uuidParam()) conversationId: string,
    @UploadedFile() file: Express.Multer.File | undefined,
  ): Promise<AttachmentUploadResponse> {
    await this.conversations.assertCanAdminSend(conversationId);
    if (!file?.buffer?.length) {
      throw new AppException(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED, {
        message: '缺少上传文件',
      });
    }
    return this.attachments.upload(
      conversationId,
      { type: 'admin', id: auth.admin.id },
      file.buffer,
    );
  }

  @Get('attachments/:id')
  async view(
    @Param('id', uuidParam()) id: string,
    @Query(new ZodPipe(attachmentVariantQuerySchema))
    query: z.output<typeof attachmentVariantQuerySchema>,
    @Res() res: Response,
  ): Promise<void> {
    const { body, contentType } = await this.attachments.getContent(id, query.variant, {
      type: 'admin',
    });
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Type', contentType);
    res.send(body);
  }
}
