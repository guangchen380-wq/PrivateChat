import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  type CustomerLoginResponse,
  type CustomerRegisterResponse,
  customerLoginRequestSchema,
  customerRegisterRequestSchema,
  recoveryCompleteRequestSchema,
  recoveryVerifyRequestSchema,
  type RegistrationStatusResponse,
} from '@privatechat/shared';
import type { Request, Response } from 'express';
import type { z } from 'zod';
import {
  clearedCookieOptions,
  CUSTOMER_COOKIE,
  requestMeta,
  sessionCookieOptions,
} from '../common/http.js';
import { ZodPipe } from '../common/zod-body.pipe.js';
import {
  AllowDuringPasswordChange,
  CurrentCustomer,
  CustomerAuthGuard,
} from './customer-auth.guard.js';
import { CustomerAuthService } from './customer-auth.service.js';
import type { CustomerAuth, IssuedSession } from './customer-session.service.js';

function setSessionCookie(res: Response, session: IssuedSession): void {
  res.cookie(CUSTOMER_COOKIE, session.token, sessionCookieOptions(session.expiresAt));
}

@Controller('c/auth')
export class CustomerAuthController {
  constructor(private readonly auth: CustomerAuthService) {}

  @Get('registration-status')
  async registrationStatus(): Promise<RegistrationStatusResponse> {
    return { open: await this.auth.registrationOpen() };
  }

  @Post('register')
  async register(
    @Body(new ZodPipe(customerRegisterRequestSchema))
    body: z.output<typeof customerRegisterRequestSchema>,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<CustomerRegisterResponse> {
    const { response, session } = await this.auth.register(body, requestMeta(req));
    setSessionCookie(res, session);
    return response;
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body(new ZodPipe(customerLoginRequestSchema))
    body: z.output<typeof customerLoginRequestSchema>,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<CustomerLoginResponse> {
    const { response, session } = await this.auth.login(body, requestMeta(req));
    setSessionCookie(res, session);
    return response;
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(CustomerAuthGuard)
  @AllowDuringPasswordChange()
  async logout(
    @CurrentCustomer() auth: CustomerAuth,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.auth.logout(auth.customer.id, auth.session.id);
    res.clearCookie(CUSTOMER_COOKIE, clearedCookieOptions());
  }

  @Post('recovery/verify')
  @HttpCode(HttpStatus.NO_CONTENT)
  async verifyRecovery(
    @Body(new ZodPipe(recoveryVerifyRequestSchema))
    body: z.output<typeof recoveryVerifyRequestSchema>,
    @Req() req: Request,
  ): Promise<void> {
    await this.auth.verifyRecoveryToken(body.token, requestMeta(req));
  }

  @Post('recovery/complete')
  @HttpCode(HttpStatus.OK)
  async completeRecovery(
    @Body(new ZodPipe(recoveryCompleteRequestSchema))
    body: z.output<typeof recoveryCompleteRequestSchema>,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<CustomerLoginResponse> {
    const { response, session } = await this.auth.completeRecovery(body, requestMeta(req));
    setSessionCookie(res, session);
    return response;
  }
}
