import { Module } from '@nestjs/common';
import { RealtimeModule } from '../chat/realtime.module.js';
import { CustomerAccountService } from './customer-account.service.js';
import { CustomerAuthController } from './customer-auth.controller.js';
import { CustomerAuthGuard } from './customer-auth.guard.js';
import { CustomerAuthService } from './customer-auth.service.js';
import { CustomerMeController } from './customer-me.controller.js';
import { CustomerSessionService } from './customer-session.service.js';

@Module({
  imports: [RealtimeModule],
  controllers: [CustomerAuthController, CustomerMeController],
  providers: [
    CustomerAuthService,
    CustomerAccountService,
    CustomerSessionService,
    CustomerAuthGuard,
  ],
  exports: [CustomerSessionService],
})
export class CustomerAuthModule {}
