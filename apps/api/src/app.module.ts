import { type MiddlewareConsumer, Module, type NestModule } from '@nestjs/common';
import { AdminAuthModule } from './admin-auth/admin-auth.module.js';
import { AdminCustomersModule } from './admin-customers/admin-customers.module.js';
import { ChatModule } from './chat/chat.module.js';
import { RealtimeModule } from './chat/realtime.module.js';
import { OriginGuardMiddleware } from './common/origin.middleware.js';
import { ConfigModule } from './config/config.module.js';
import { CustomerAuthModule } from './customer-auth/customer-auth.module.js';
import { HealthModule } from './health/health.module.js';
import { LoggerModule } from './logger/logger.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { SecurityModule } from './security/security.module.js';
import { StorageModule } from './storage/storage.module.js';

@Module({
  imports: [
    ConfigModule,
    LoggerModule,
    PrismaModule,
    StorageModule,
    SecurityModule,
    RealtimeModule,
    HealthModule,
    CustomerAuthModule,
    AdminAuthModule,
    AdminCustomersModule,
    ChatModule,
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(OriginGuardMiddleware).forRoutes('*path');
  }
}
