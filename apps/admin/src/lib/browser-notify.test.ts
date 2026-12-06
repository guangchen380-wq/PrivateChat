import { afterEach, describe, expect, it, vi } from 'vitest';
import { getNotificationPermission, shouldShowBackgroundNotification } from './browser-notify.js';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('browser-notify (admin)', () => {
  it('treats missing API as unsupported', () => {
    expect(getNotificationPermission()).toBe('unsupported');
  });

  it('shows background notify when granted and hidden', () => {
    vi.stubGlobal('Notification', { permission: 'granted' });
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    expect(shouldShowBackgroundNotification(true, false)).toBe(true);
    expect(shouldShowBackgroundNotification(false, true)).toBe(true);
  });
});
