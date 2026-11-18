import { z } from 'zod';
import {
  ADMIN_PASSWORD_MIN_LENGTH,
  checkPasswordRules,
  CUSTOMER_PASSWORD_MIN_LENGTH,
  PASSWORD_RULE_MESSAGES,
} from './password-rules.js';
import { nicknameSchema, phoneSchema, realNameSchema, timezoneSchema } from './profile-fields.js';

/** 密码字段本身只限制最大字节量，具体规则在 refine 中检查，以便给出准确提示。 */
const rawPassword = z.string().min(1, '请输入密码').max(1024, '密码太长');

function passwordWithRules(minLength: number) {
  return rawPassword.superRefine((value, ctx) => {
    const violation = checkPasswordRules(value, { minLength });
    if (violation === 'too_short') {
      ctx.addIssue({ code: 'custom', message: `密码至少需要 ${minLength} 位` });
    } else if (violation) {
      ctx.addIssue({ code: 'custom', message: PASSWORD_RULE_MESSAGES[violation] });
    }
  });
}

const PASSWORD_MISMATCH = '两次输入的密码不一致';

// ---------- 客户 ----------

export const customerRegisterRequestSchema = z
  .object({
    nickname: nicknameSchema,
    realName: realNameSchema.nullish().transform((v) => v ?? null),
    phone: phoneSchema.nullish().transform((v) => v ?? null),
    password: passwordWithRules(CUSTOMER_PASSWORD_MIN_LENGTH),
    passwordConfirm: z.string(),
    /** 蜜罐字段：页面上对正常用户不可见，正常情况下必须为空。 */
    website: z.string().optional(),
    timezone: timezoneSchema,
  })
  .refine((v) => v.password === v.passwordConfirm, {
    message: PASSWORD_MISMATCH,
    path: ['passwordConfirm'],
  });
export type CustomerRegisterRequest = z.input<typeof customerRegisterRequestSchema>;

export const customerLoginRequestSchema = z.object({
  loginCode: z.string().max(64),
  password: rawPassword,
  timezone: timezoneSchema,
});
export type CustomerLoginRequest = z.input<typeof customerLoginRequestSchema>;

export const customerUpdateMeRequestSchema = z.strictObject({
  nickname: nicknameSchema,
});
export type CustomerUpdateMeRequest = z.input<typeof customerUpdateMeRequestSchema>;

export const customerChangePasswordRequestSchema = z
  .object({
    /** 处于"必须修改密码"状态时可以不填。 */
    currentPassword: z.string().max(1024).optional(),
    newPassword: passwordWithRules(CUSTOMER_PASSWORD_MIN_LENGTH),
    newPasswordConfirm: z.string(),
    revokeOtherSessions: z.boolean().default(true),
  })
  .refine((v) => v.newPassword === v.newPasswordConfirm, {
    message: PASSWORD_MISMATCH,
    path: ['newPasswordConfirm'],
  });
export type CustomerChangePasswordRequest = z.input<typeof customerChangePasswordRequestSchema>;

export const recoveryVerifyRequestSchema = z.object({
  token: z.string().min(1).max(128),
});

export const recoveryCompleteRequestSchema = z
  .object({
    token: z.string().min(1).max(128),
    newPassword: passwordWithRules(CUSTOMER_PASSWORD_MIN_LENGTH),
    newPasswordConfirm: z.string(),
    timezone: timezoneSchema,
  })
  .refine((v) => v.newPassword === v.newPasswordConfirm, {
    message: PASSWORD_MISMATCH,
    path: ['newPasswordConfirm'],
  });
export type RecoveryCompleteRequest = z.input<typeof recoveryCompleteRequestSchema>;

export interface CustomerProfile {
  loginCode: string;
  nickname: string;
  realName: string | null;
  phone: string | null;
  mustChangePassword: boolean;
}

export interface CustomerRegisterResponse {
  loginCode: string;
  profile: CustomerProfile;
}

export interface CustomerLoginResponse {
  profile: CustomerProfile;
  mustChangePassword: boolean;
}

export interface RegistrationStatusResponse {
  open: boolean;
}

/** 设备（登录会话）列表中的一项。 */
export interface SessionInfo {
  id: string;
  deviceType: string;
  createdAt: string;
  lastActiveAt: string;
  current: boolean;
}

// ---------- 管理员 ----------

export const adminLoginRequestSchema = z.object({
  username: z.string().trim().min(1).max(64),
  password: rawPassword,
});

export const mfaCodeRequestSchema = z.object({
  /** 6 位验证码或一次性恢复码。 */
  code: z.string().trim().min(1).max(32),
});

export const adminChangePasswordRequestSchema = z
  .object({
    currentPassword: rawPassword,
    newPassword: passwordWithRules(ADMIN_PASSWORD_MIN_LENGTH),
    newPasswordConfirm: z.string(),
    revokeOtherSessions: z.boolean().default(true),
  })
  .refine((v) => v.newPassword === v.newPasswordConfirm, {
    message: PASSWORD_MISMATCH,
    path: ['newPasswordConfirm'],
  });

export interface AdminLoginResponse {
  next: 'mfa' | 'mfa_setup';
}

export interface AdminMfaSetupInfo {
  /** 用于生成二维码的 otpauth:// 地址。 */
  otpauthUrl: string;
  /** 无法扫码时手动输入的密钥（Base32）。 */
  secret: string;
}

export interface AdminMfaSetupResponse {
  /** 一次性恢复码，只在此处返回一次。 */
  recoveryCodes: string[];
}

export interface AdminProfile {
  username: string;
  displayName: string;
}
