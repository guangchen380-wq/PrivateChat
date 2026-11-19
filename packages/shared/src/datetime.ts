/**
 * 聊天界面时间显示（ACC / NET-05）：默认按查看者设备本地时区。
 * 测试时可传入 `timeZone` 模拟北京、多伦多、东京等环境。
 */
export function formatChatMessageTime(
  iso: string,
  options?: Intl.DateTimeFormatOptions & { timeZone?: string },
): string {
  try {
    const date = new Date(iso);
    return date.toLocaleTimeString(undefined, {
      hour: '2-digit',
      minute: '2-digit',
      ...options,
    });
  } catch {
    return '';
  }
}

/** 用于断言：给定 ISO 时间在某个 IANA 时区的小时数（24 小时制）。 */
export function messageHourInTimeZone(iso: string, timeZone: string): number {
  const part = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour: 'numeric',
    hour12: false,
  }).format(new Date(iso));
  return Number(part);
}
