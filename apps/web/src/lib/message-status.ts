import type { ConversationCursors } from '@privatechat/shared';

export type OutboundStatus = 'sent' | 'delivered' | 'read';

/** 客户发送的消息在运营者侧的送达/已读状态。 */
export function customerOutboundStatus(
  seq: string,
  cursors: ConversationCursors | undefined,
): OutboundStatus {
  if (!cursors) return 'sent';
  const value = BigInt(seq);
  if (value <= BigInt(cursors.adminReadSeq)) return 'read';
  if (value <= BigInt(cursors.adminDeliveredSeq)) return 'delivered';
  return 'sent';
}

export const OUTBOUND_STATUS_LABEL: Record<OutboundStatus, string> = {
  sent: '已发送',
  delivered: '已送达',
  read: '已读',
};
