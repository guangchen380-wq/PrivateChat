import type { MessageKind } from './messages.js';

/** 系统通知正文（不含 HTML；控制长度便于移动端展示）。 */
export function messageNotificationBody(kind: MessageKind, text: string | null): string {
  if (kind === 'image') return '收到一张图片';
  const trimmed = text?.trim() ?? '';
  if (!trimmed) return '新消息';
  if (trimmed.length <= 80) return trimmed;
  return `${trimmed.slice(0, 77)}...`;
}
