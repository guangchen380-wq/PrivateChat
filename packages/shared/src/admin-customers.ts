import { z } from 'zod';
import { nicknameSchema, phoneSchema, realNameSchema } from './profile-fields.js';

export const CUSTOMER_STATUSES = ['active', 'disabled', 'deleted'] as const;
export type CustomerStatus = (typeof CUSTOMER_STATUSES)[number];

export const CUSTOMER_SORTS = ['lastMessage', 'registered', 'lastActive'] as const;
export type CustomerSort = (typeof CUSTOMER_SORTS)[number];

export const CUSTOMER_LIST_PAGE_SIZE = 50;

export const customerListQuerySchema = z.object({
  q: z.string().trim().max(64).optional(),
  status: z.enum(CUSTOMER_STATUSES).optional(),
  unreadOnly: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  sort: z.enum(CUSTOMER_SORTS).default('lastMessage'),
  cursor: z.string().max(64).optional(),
});
export type CustomerListQuery = z.input<typeof customerListQuerySchema>;

export const adminUpdateCustomerRequestSchema = z
  .strictObject({
    nickname: nicknameSchema.optional(),
    realName: realNameSchema.nullable().optional(),
    phone: phoneSchema.nullable().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: '没有需要修改的内容' });

export const disableCustomerRequestSchema = z.object({
  reason: z.string().trim().max(200).optional(),
});

export const deleteCustomerRequestSchema = z.object({
  confirmLoginCode: z.string().trim().min(1).max(64),
});

export const registrationSettingRequestSchema = z.object({
  open: z.boolean(),
});

const noteContent = z.string().trim().min(1, '备注不能为空').max(2000, '备注不能超过 2000 字');

export const createAdminNoteRequestSchema = z.object({
  content: noteContent,
});

export const updateAdminNoteRequestSchema = z.object({
  content: noteContent,
});

export interface AdminCustomerNote {
  id: string;
  content: string;
  createdAt: string;
  updatedAt: string;
  authorDisplayName: string;
}

export interface AdminCustomerSummary {
  id: string;
  loginCode: string;
  nickname: string;
  realName: string | null;
  phone: string | null;
  status: CustomerStatus;
  createdAt: string;
  lastActiveAt: string | null;
  lastMessageAt: string | null;
  unreadCount: number;
}

export interface AdminCustomerListResponse {
  items: AdminCustomerSummary[];
  nextCursor: string | null;
}

export interface AdminCustomerDetail extends AdminCustomerSummary {
  conversationId: string;
  lastLoginAt: string | null;
  lastTimezone: string | null;
  mustChangePassword: boolean;
  disabledAt: string | null;
  disabledReason: string | null;
  deletedAt: string | null;
  registeredIp: string | null;
}

export interface AdminCustomerSession {
  id: string;
  deviceType: string;
  createdAt: string;
  lastActiveAt: string;
  lastIp: string | null;
}

export interface PasswordResetResponse {
  /** 一次性临时密码，只在此处返回一次。 */
  temporaryPassword: string;
}

export interface RecoveryLinkResponse {
  /** 一次性恢复链接，只在此处返回一次。 */
  url: string;
  expiresAt: string;
}

export interface AuditLogEntry {
  id: string;
  actorType: 'admin' | 'customer' | 'system';
  actorId: string | null;
  action: string;
  targetType: string | null;
  targetId: string | null;
  ip: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface AuditLogListResponse {
  items: AuditLogEntry[];
  nextCursor: string | null;
}
