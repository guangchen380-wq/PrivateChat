import { Module } from '@nestjs/common';
import { AdminAuthController, AdminMeController } from './admin-auth.controller.js';
import { AdminAuthGuard, AdminPendingGuard } from './admin-auth.guard.js';
import { AdminAuthService } from './admin-auth.service.js';
import { AdminMfaService } from './admin-mfa.service.js';
import { AdminSessionService } from './admin-session.service.js';

@Module({
  controllers: [AdminAuthController, AdminMeController],
  providers: [
    AdminAuthService,
    AdminMfaService,
    AdminSessionService,
    AdminAuthGuard,
    AdminPendingGuard,
  ],
  exports: [AdminSessionService, AdminAuthGuard],
})
export class AdminAuthModule {}
