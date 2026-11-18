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
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  type AdminCustomerDetail,
  type AdminCustomerListResponse,
  type AdminCustomerNote,
  type AdminCustomerSession,
  adminUpdateCustomerRequestSchema,
  createAdminNoteRequestSchema,
  customerListQuerySchema,
  deleteCustomerRequestSchema,
  disableCustomerRequestSchema,
  type PasswordResetResponse,
  type RecoveryLinkResponse,
  updateAdminNoteRequestSchema,
} from '@privatechat/shared';
import type { Request } from 'express';
import type { z } from 'zod';
import { AdminAuthGuard, CurrentAdmin, RequireReauth } from '../admin-auth/admin-auth.guard.js';
import type { AdminAuth } from '../admin-auth/admin-session.service.js';
import { requestMeta } from '../common/http.js';
import { uuidParam } from '../common/uuid-param.js';
import { ZodPipe } from '../common/zod-body.pipe.js';
import { AdminCustomersService } from './admin-customers.service.js';

@Controller('a/customers')
@UseGuards(AdminAuthGuard)
export class AdminCustomersController {
  constructor(private readonly customers: AdminCustomersService) {}

  @Get()
  list(
    @Query(new ZodPipe(customerListQuerySchema)) query: z.output<typeof customerListQuerySchema>,
  ): Promise<AdminCustomerListResponse> {
    return this.customers.list(query);
  }

  @Get(':id')
  detail(@Param('id', uuidParam()) id: string): Promise<AdminCustomerDetail> {
    return this.customers.detail(id);
  }

  @Patch(':id')
  update(
    @CurrentAdmin() auth: AdminAuth,
    @Param('id', uuidParam()) id: string,
    @Body(new ZodPipe(adminUpdateCustomerRequestSchema))
    body: z.output<typeof adminUpdateCustomerRequestSchema>,
    @Req() req: Request,
  ): Promise<AdminCustomerDetail> {
    return this.customers.update(auth.admin.id, id, body, requestMeta(req).ip);
  }

  @Post(':id/disable')
  @HttpCode(HttpStatus.OK)
  disable(
    @CurrentAdmin() auth: AdminAuth,
    @Param('id', uuidParam()) id: string,
    @Body(new ZodPipe(disableCustomerRequestSchema))
    body: z.output<typeof disableCustomerRequestSchema>,
    @Req() req: Request,
  ): Promise<AdminCustomerDetail> {
    return this.customers.disable(auth.admin.id, id, body.reason, requestMeta(req).ip);
  }

  @Post(':id/enable')
  @HttpCode(HttpStatus.OK)
  enable(
    @CurrentAdmin() auth: AdminAuth,
    @Param('id', uuidParam()) id: string,
    @Req() req: Request,
  ): Promise<AdminCustomerDetail> {
    return this.customers.enable(auth.admin.id, id, requestMeta(req).ip);
  }

  @Post(':id/delete')
  @HttpCode(HttpStatus.OK)
  @RequireReauth()
  delete(
    @CurrentAdmin() auth: AdminAuth,
    @Param('id', uuidParam()) id: string,
    @Body(new ZodPipe(deleteCustomerRequestSchema))
    body: z.output<typeof deleteCustomerRequestSchema>,
    @Req() req: Request,
  ): Promise<AdminCustomerDetail> {
    return this.customers.delete(auth.admin.id, id, body.confirmLoginCode, requestMeta(req).ip);
  }

  @Post(':id/password-reset')
  @HttpCode(HttpStatus.OK)
  @RequireReauth()
  resetPassword(
    @CurrentAdmin() auth: AdminAuth,
    @Param('id', uuidParam()) id: string,
    @Req() req: Request,
  ): Promise<PasswordResetResponse> {
    return this.customers.resetPassword(auth.admin.id, id, requestMeta(req).ip);
  }

  @Post(':id/recovery-links')
  @RequireReauth()
  createRecoveryLink(
    @CurrentAdmin() auth: AdminAuth,
    @Param('id', uuidParam()) id: string,
    @Req() req: Request,
  ): Promise<RecoveryLinkResponse> {
    return this.customers.createRecoveryLink(auth.admin.id, id, requestMeta(req).ip);
  }

  @Get(':id/notes')
  listNotes(@Param('id', uuidParam()) id: string): Promise<AdminCustomerNote[]> {
    return this.customers.listNotes(id);
  }

  @Post(':id/notes')
  @HttpCode(HttpStatus.CREATED)
  createNote(
    @CurrentAdmin() auth: AdminAuth,
    @Param('id', uuidParam()) id: string,
    @Body(new ZodPipe(createAdminNoteRequestSchema))
    body: z.output<typeof createAdminNoteRequestSchema>,
    @Req() req: Request,
  ): Promise<AdminCustomerNote> {
    return this.customers.createNote(auth.admin.id, id, body, requestMeta(req).ip);
  }

  @Patch(':id/notes/:noteId')
  updateNote(
    @CurrentAdmin() auth: AdminAuth,
    @Param('id', uuidParam()) id: string,
    @Param('noteId', uuidParam()) noteId: string,
    @Body(new ZodPipe(updateAdminNoteRequestSchema))
    body: z.output<typeof updateAdminNoteRequestSchema>,
    @Req() req: Request,
  ): Promise<AdminCustomerNote> {
    return this.customers.updateNote(auth.admin.id, id, noteId, body, requestMeta(req).ip);
  }

  @Delete(':id/notes/:noteId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteNote(
    @CurrentAdmin() auth: AdminAuth,
    @Param('id', uuidParam()) id: string,
    @Param('noteId', uuidParam()) noteId: string,
    @Req() req: Request,
  ): Promise<void> {
    await this.customers.deleteNote(auth.admin.id, id, noteId, requestMeta(req).ip);
  }

  @Get(':id/sessions')
  listSessions(@Param('id', uuidParam()) id: string): Promise<AdminCustomerSession[]> {
    return this.customers.listSessions(id);
  }

  @Delete(':id/sessions/:sessionId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async revokeSession(
    @CurrentAdmin() auth: AdminAuth,
    @Param('id', uuidParam()) id: string,
    @Param('sessionId', uuidParam()) sessionId: string,
    @Req() req: Request,
  ): Promise<void> {
    await this.customers.revokeSession(auth.admin.id, id, sessionId, requestMeta(req).ip);
  }

  @Delete(':id/sessions')
  @HttpCode(HttpStatus.OK)
  @RequireReauth()
  async revokeAllSessions(
    @CurrentAdmin() auth: AdminAuth,
    @Param('id', uuidParam()) id: string,
    @Req() req: Request,
  ): Promise<{ revoked: number }> {
    return {
      revoked: await this.customers.revokeAllSessions(auth.admin.id, id, requestMeta(req).ip),
    };
  }
}
