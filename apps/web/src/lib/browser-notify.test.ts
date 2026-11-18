import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  getNotificationPermission,
  isNotificationSupported,
  shouldShowBackgroundNotification,
} from './browser-notify.js';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('browser-notify', () => {
  it('detects missing Notification API', () => {
    expect(getNotificationPermission()).toBe('unsupported');
    expect(isNotificationSupported()).toBe(false);
  });

  it('respects notifyEnabled and visibility', () => {
    vi.stubGlobal('Notification', { permission: 'granted' });
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    expect(shouldShowBackgroundNotification(true)).toBe(true);
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    expect(shouldShowBackgroundNotification(true)).toBe(false);
    expect(shouldShowBackgroundNotification(false)).toBe(false);
  });
});
