import { describe, expect, it } from 'vitest';
import { customerOutboundStatus } from './message-status.js';

const cursors = {
  adminDeliveredSeq: '5',
  adminReadSeq: '3',
  customerDeliveredSeq: '10',
  customerReadSeq: '10',
};

describe('customerOutboundStatus', () => {
  it('marks read up to admin read cursor', () => {
    expect(customerOutboundStatus('3', cursors)).toBe('read');
  });

  it('marks delivered between read and delivered cursor', () => {
    expect(customerOutboundStatus('4', cursors)).toBe('delivered');
  });

  it('marks sent beyond delivered cursor', () => {
    expect(customerOutboundStatus('6', cursors)).toBe('sent');
  });
});
