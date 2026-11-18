import { describe, expect, it } from 'vitest';
import { messageNotificationBody } from './notifications.js';

describe('messageNotificationBody', () => {
  it('formats image and text', () => {
    expect(messageNotificationBody('image', null)).toBe('收到一张图片');
    expect(messageNotificationBody('text', '  hello ')).toBe('hello');
  });

  it('truncates long text', () => {
    const long = 'a'.repeat(100);
    expect(messageNotificationBody('text', long)).toHaveLength(80);
    expect(messageNotificationBody('text', long).endsWith('...')).toBe(true);
  });
});
