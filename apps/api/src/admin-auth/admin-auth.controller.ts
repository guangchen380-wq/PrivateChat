import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  type AdminLoginResponse,
  type AdminMfaSetupInfo,
  type AdminMfaSetupResponse,
  type AdminProfile,
  adminChangePasswordRequestSchema,
  adminLoginRequestSchema,
  mfaCodeRequestSchema,
  type SessionInfo,
} from '@privatechat/shared';
import type { Request, Response } from 'express';
import type { z } from 'zod';
import {
  ADMIN_COOKIE,
  clearedCookieOptions,
  requestMeta,
  sessionCookieOptions,
} from '../common/http.js';
import { uuidParam } from '../common/uuid-param.js';
import { ZodPipe } from '../common/zod-body.pipe.js';
import {
  AdminAuthGuard,
  AdminPendingGuard,
  CurrentAdmin,
  RequireReauth,
} from './admin-auth.guard.js';
import { AdminAuthService } from './admin-auth.service.js';
import {
  type AdminAuth,
  AdminSessionService,
  type IssuedAdminSession,
} from './admin-session.service.js';

type MfaCodeBody = z.output<typeof mfaCodeRequestSchema>;

function setSessionCookie(res: Response, session: IssuedAdminSession): void {
  res.cookie(ADMIN_COOKIE, session.token, sessionCookieOptions(session.expiresAt));
}

@Controller('a/auth')
export class AdminAuthController {
  constructor(private readonly auth: AdminAuthService) {}

  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body(new ZodPipe(adminLoginRequestSchema)) body: z.output<typeof adminLoginRequestSchema>,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AdminLoginResponse> {
    const { response, session } = await this.auth.login(body, requestMeta(req));
    setSessionCookie(res, session);
    return response;
  }

  @Post('mfa')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(AdminPendingGuard)
  async verifyMfa(
    @CurrentAdmin() auth: AdminAuth,
    @Body(new ZodPipe(mfaCodeRequestSchema)) body: MfaCodeBody,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    setSessionCookie(res, await this.auth.verifyMfa(auth, body.code, requestMeta(req)));
  }

  @Get('mfa/setup')
  @UseGuards(AdminPendingGuard)
  beginMfaSetup(@CurrentAdmin() auth: AdminAuth): Promise<AdminMfaSetupInfo> {
    return this.auth.beginMfaSetup(auth);
  }

  @Post('mfa/setup')
  @HttpCode(HttpStatus.OK)
  @UseGuards(AdminPendingGuard)
  async completeMfaSetup(
    @CurrentAdmin() auth: AdminAuth,
    @Body(new ZodPipe(mfaCodeRequestSchema)) body: MfaCodeBody,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AdminMfaSetupResponse> {
    const { response, session } = await this.auth.completeMfaSetup(
      auth,
      body.code,
      requestMeta(req),
    );
    setSessionCookie(res, session);
    return response;
  }

  @Post('reauth')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(AdminAuthGuard)
  async reauth(
    @CurrentAdmin() auth: AdminAuth,
    @Body(new ZodPipe(mfaCodeRequestSchema)) body: MfaCodeBody,
    @Req() req: Request,
  ): Promise<void> {
    await this.auth.reauth(auth, body.code, requestMeta(req));
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(AdminAuthGuard)
  async logout(
    @CurrentAdmin() auth: AdminAuth,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.auth.logout(auth);
    res.clearCookie(ADMIN_COOKIE, clearedCookieOptions());
  }
}

@Controller('a/me')
@UseGuards(AdminAuthGuard)
export class AdminMeController {
  constructor(
    private readonly auth: AdminAuthService,
    private readonly sessions: AdminSessionService,
  ) {}

  @Get()
  me(@CurrentAdmin() auth: AdminAuth): AdminProfile {
    return { username: auth.admin.username, displayName: auth.admin.displayName };
  }

  @Post('password')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireReauth()
  async changePassword(
    @CurrentAdmin() auth: AdminAuth,
    @Body(new ZodPipe(adminChangePasswordRequestSchema))
    body: z.output<typeof adminChangePasswordRequestSchema>,
    @Req() req: Request,
  ): Promise<void> {
    await this.auth.changePassword(auth, body, requestMeta(req));
  }

  @Get('sessions')
  listSessions(@CurrentAdmin() auth: AdminAuth): Promise<SessionInfo[]> {
    return this.sessions.listActive(auth.admin.id, auth.session.id);
  }

  @Delete('sessions/:sessionId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async revokeSession(
    @CurrentAdmin() auth: AdminAuth,
    @Param('sessionId', uuidParam()) sessionId: string,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.auth.revokeOwnSession(auth, sessionId, requestMeta(req));
    if (sessionId === auth.session.id) res.clearCookie(ADMIN_COOKIE, clearedCookieOptions());
  }
}
