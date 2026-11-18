import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  type CustomerProfile,
  customerChangePasswordRequestSchema,
  customerUpdateMeRequestSchema,
  type SessionInfo,
} from '@privatechat/shared';
import type { Request, Response } from 'express';
import type { z } from 'zod';
import { clearedCookieOptions, CUSTOMER_COOKIE, requestMeta } from '../common/http.js';
import { uuidParam } from '../common/uuid-param.js';
import { ZodPipe } from '../common/zod-body.pipe.js';
import { CustomerAccountService } from './customer-account.service.js';
import {
  AllowDuringPasswordChange,
  CurrentCustomer,
  CustomerAuthGuard,
} from './customer-auth.guard.js';
import { toCustomerProfile } from './customer-profile.js';
import { type CustomerAuth, CustomerSessionService } from './customer-session.service.js';

/** 客户的资料、密码与设备。所有接口只操作当前登录的客户，不接收客户 ID。 */
@Controller('c/me')
@UseGuards(CustomerAuthGuard)
export class CustomerMeController {
  constructor(
    private readonly account: CustomerAccountService,
    private readonly sessions: CustomerSessionService,
  ) {}

  @Get()
  @AllowDuringPasswordChange()
  me(@CurrentCustomer() auth: CustomerAuth): CustomerProfile {
    return toCustomerProfile(auth.customer);
  }

  @Patch()
  updateMe(
    @CurrentCustomer() auth: CustomerAuth,
    @Body(new ZodPipe(customerUpdateMeRequestSchema))
    body: z.output<typeof customerUpdateMeRequestSchema>,
  ): Promise<CustomerProfile> {
    return this.account.updateNickname(auth.customer.id, body.nickname);
  }

  @Post('password')
  @HttpCode(HttpStatus.OK)
  @AllowDuringPasswordChange()
  changePassword(
    @CurrentCustomer() auth: CustomerAuth,
    @Body(new ZodPipe(customerChangePasswordRequestSchema))
    body: z.output<typeof customerChangePasswordRequestSchema>,
    @Req() req: Request,
  ): Promise<CustomerProfile> {
    return this.account.changePassword(auth, body, requestMeta(req));
  }

  @Get('sessions')
  listSessions(@CurrentCustomer() auth: CustomerAuth): Promise<SessionInfo[]> {
    return this.sessions.listActive(auth.customer.id, auth.session.id);
  }

  @Delete('sessions/:sessionId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async revokeSession(
    @CurrentCustomer() auth: CustomerAuth,
    @Param('sessionId', uuidParam()) sessionId: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.account.revokeOwnSession(auth, sessionId);
    if (sessionId === auth.session.id) res.clearCookie(CUSTOMER_COOKIE, clearedCookieOptions());
  }
}
