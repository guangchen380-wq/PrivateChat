import type { ConversationCursors } from '@privatechat/shared';

export type OutboundStatus = 'sent' | 'delivered' | 'read';

/** 运营者发送的消息在客户侧的送达/已读状态。 */
export function adminOutboundStatus(
  seq: string,
  cursors: ConversationCursors | undefined,
): OutboundStatus {
  if (!cursors) return 'sent';
  const value = BigInt(seq);
  if (value <= BigInt(cursors.customerReadSeq)) return 'read';
  if (value <= BigInt(cursors.customerDeliveredSeq)) return 'delivered';
  return 'sent';
}

export const OUTBOUND_STATUS_LABEL: Record<OutboundStatus, string> = {
  sent: '已发送',
  delivered: '已送达',
  read: '已读',
};
