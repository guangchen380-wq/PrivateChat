import type { CustomerProfile } from '@privatechat/shared';
import type { Customer } from '../generated/prisma/client.js';

/** 客户自己能看到的资料。不含内部 ID、注册 IP、停用原因等仅后台可见的字段（ISO-07）。 */
export function toCustomerProfile(customer: Customer): CustomerProfile {
  return {
    loginCode: customer.loginCode,
    nickname: customer.nickname,
    realName: customer.realName,
    phone: customer.phone,
    mustChangePassword: customer.mustChangePassword,
  };
}

/** 浏览器上报的时区必须是 IANA 时区名，否则忽略。 */
export function validTimezone(timezone: string | undefined): string | undefined {
  if (!timezone) return undefined;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone });
    return timezone;
  } catch {
    return undefined;
  }
}
