import { describe, expect, it } from 'vitest';
import { formatChatMessageTime, messageHourInTimeZone } from './datetime.js';

const sample = '2026-06-15T12:00:00.000Z';

describe('NET-05: cross-timezone message display', () => {
  it('maps the same UTC instant to local hours in Beijing, Toronto and Tokyo', () => {
    expect(messageHourInTimeZone(sample, 'Asia/Shanghai')).toBe(20);
    expect(messageHourInTimeZone(sample, 'America/Toronto')).toBe(8);
    expect(messageHourInTimeZone(sample, 'Asia/Tokyo')).toBe(21);
  });

  it('formatChatMessageTime respects an explicit timeZone', () => {
    const shanghai = formatChatMessageTime(sample, {
      timeZone: 'Asia/Shanghai',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    expect(shanghai).toMatch(/20:00/);
  });
});
