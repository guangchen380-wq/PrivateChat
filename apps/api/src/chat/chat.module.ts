import { Module } from '@nestjs/common';
import { AdminAuthModule } from '../admin-auth/admin-auth.module.js';
import { AttachmentsModule } from '../attachments/attachments.module.js';
import { CustomerAuthModule } from '../customer-auth/customer-auth.module.js';
import { AdminChatController } from './admin-chat.controller.js';
import { AdminGateway } from './admin.gateway.js';
import { ConversationService } from './conversation.service.js';
import { CustomerChatController } from './customer-chat.controller.js';
import { CustomerGateway } from './customer.gateway.js';
import { MessageService } from './message.service.js';
import { RealtimeModule } from './realtime.module.js';

@Module({
  imports: [RealtimeModule, CustomerAuthModule, AdminAuthModule, AttachmentsModule],
  controllers: [CustomerChatController, AdminChatController],
  providers: [MessageService, ConversationService, CustomerGateway, AdminGateway],
  exports: [MessageService, ConversationService],
})
export class ChatModule {}
