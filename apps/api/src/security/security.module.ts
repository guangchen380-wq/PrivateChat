import { Global, Module } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { Clock } from '../common/clock.js';
import { SettingsService } from '../settings/settings.service.js';
import { LoginCodeGenerator } from './login-code.generator.js';
import { LoginThrottle } from './login-throttle.service.js';
import { PasswordHasher } from './password-hasher.service.js';
import { PasswordPolicy } from './password-policy.service.js';

@Global()
@Module({
  providers: [
    Clock,
    PasswordHasher,
    PasswordPolicy,
    LoginCodeGenerator,
    LoginThrottle,
    AuditService,
    SettingsService,
  ],
  exports: [
    Clock,
    PasswordHasher,
    PasswordPolicy,
    LoginCodeGenerator,
    LoginThrottle,
    AuditService,
    SettingsService,
  ],
})
export class SecurityModule {}
