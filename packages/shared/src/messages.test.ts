import { describe, expect, it } from 'vitest';
import { sendTextMessageRequestSchema, TEXT_MESSAGE_MAX_LENGTH } from './messages.js';

describe('sendTextMessageRequestSchema', () => {
  it('accepts up to 10000 characters', () => {
    const text = 'a'.repeat(TEXT_MESSAGE_MAX_LENGTH);
    expect(
      sendTextMessageRequestSchema.safeParse({
        kind: 'text',
        text,
        clientMessageId: crypto.randomUUID(),
      }).success,
    ).toBe(true);
  });

  it('rejects blank and too long text', () => {
    const tooLong = 'a'.repeat(TEXT_MESSAGE_MAX_LENGTH + 1);
    const blank = '   ';
    for (const text of [tooLong, blank]) {
      expect(
        sendTextMessageRequestSchema.safeParse({
          kind: 'text',
          text,
          clientMessageId: crypto.randomUUID(),
        }).success,
      ).toBe(false);
    }
  });
});
