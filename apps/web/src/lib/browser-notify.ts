import type { ChatMessage } from '@privatechat/shared';
import { messageNotificationBody } from '@privatechat/shared';

export type NotificationPermissionState = NotificationPermission | 'unsupported';

export function getNotificationPermission(): NotificationPermissionState {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  return Notification.permission;
}

export function isNotificationSupported(): boolean {
  return getNotificationPermission() !== 'unsupported';
}

export function notificationStatusLabel(permission: NotificationPermissionState): string {
  if (permission === 'unsupported') return '当前浏览器不支持系统通知';
  if (permission === 'denied') return '通知权限已被拒绝，请在浏览器站点设置中开启';
  if (permission === 'granted') return '已允许系统通知';
  return '尚未申请通知权限';
}

export async function requestNotificationPermission(): Promise<NotificationPermissionState> {
  if (!isNotificationSupported()) return 'unsupported';
  return Notification.requestPermission();
}

/** 页面在后台时是否弹出系统通知（含已开「提示音」但通知勾选未开的情况，靠通知带响铃）。 */
export function shouldShowBackgroundNotification(
  notifyEnabled: boolean,
  soundEnabled: boolean,
): boolean {
  if (!notifyEnabled && !soundEnabled) return false;
  if (getNotificationPermission() !== 'granted') return false;
  return document.visibilityState === 'hidden';
}

export function notifyIncomingChatMessage(
  message: Pick<ChatMessage, 'kind' | 'text' | 'seq' | 'senderType'>,
  opts: {
    title: string;
    notifyEnabled: boolean;
    soundEnabled: boolean;
    incomingFrom: ChatMessage['senderType'];
  },
): void {
  if (message.senderType !== opts.incomingFrom) return;
  if (!shouldShowBackgroundNotification(opts.notifyEnabled, opts.soundEnabled)) return;
  if (typeof Notification === 'undefined') return;

  const body: string = messageNotificationBody(message.kind, message.text);
  const notification = new Notification(opts.title, {
    body,
    tag: `pc-msg-${message.seq}`,
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    silent: !opts.soundEnabled,
  });
  notification.onclick = () => {
    window.focus();
    notification.close();
  };
}