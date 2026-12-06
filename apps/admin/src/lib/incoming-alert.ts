import type { ChatMessage } from '@privatechat/shared';
import { notifyIncomingChatMessage } from './browser-notify.js';
import { playMessagePing, unlockAudio } from './notify-sound.js';
import { loadPrefs } from './prefs.js';

/** 客户发来消息时的提示音（前台）与系统通知（后台）。 */
export function alertIncomingCustomerMessage(
  message: ChatMessage,
  title = '运营后台 · 新消息',
): void {
  if (message.senderType !== 'customer') return;
  const prefs = loadPrefs();
  if (prefs.soundEnabled && document.visibilityState === 'visible') {
    unlockAudio();
    playMessagePing();
  }
  notifyIncomingChatMessage(message, {
    title,
    notifyEnabled: prefs.notifyEnabled,
    soundEnabled: prefs.soundEnabled,
    incomingFrom: 'customer',
  });
}