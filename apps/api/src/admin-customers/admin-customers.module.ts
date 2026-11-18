import { Module } from '@nestjs/common';
import { AdminAuthModule } from '../admin-auth/admin-auth.module.js';
import { AdminSystemController } from '../admin-system/admin-system.controller.js';
import { CustomerAuthModule } from '../customer-auth/customer-auth.module.js';
import { AdminCustomersController } from './admin-customers.controller.js';
import { AdminCustomersService } from './admin-customers.service.js';

@Module({
  imports: [AdminAuthModule, CustomerAuthModule],
  controllers: [AdminCustomersController, AdminSystemController],
  providers: [AdminCustomersService],
})
export class AdminCustomersModule {}
