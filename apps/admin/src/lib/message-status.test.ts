import { describe, expect, it } from 'vitest';
import { adminOutboundStatus } from './message-status.js';

describe('adminOutboundStatus', () => {
  const cursors = {
    adminDeliveredSeq: '0',
    adminReadSeq: '0',
    customerDeliveredSeq: '5',
    customerReadSeq: '3',
  };

  it('classifies by customer cursors', () => {
    expect(adminOutboundStatus('2', cursors)).toBe('read');
    expect(adminOutboundStatus('4', cursors)).toBe('delivered');
    expect(adminOutboundStatus('6', cursors)).toBe('sent');
  });
});
