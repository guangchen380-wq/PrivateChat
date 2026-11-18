import type { ChatMessage, ConversationCursors } from '@privatechat/shared';
import type { AdminUser, Conversation, Message } from '../generated/prisma/client.js';
import { seqToString } from './seq.js';

type MessageWithAdmin = Message & { senderAdmin?: AdminUser | null };

export function toCursors(conv: Conversation): ConversationCursors {
  return {
    adminDeliveredSeq: seqToString(conv.adminDeliveredSeq),
    adminReadSeq: seqToString(conv.adminReadSeq),
    customerDeliveredSeq: seqToString(conv.customerDeliveredSeq),
    customerReadSeq: seqToString(conv.customerReadSeq),
  };
}

export function toChatMessage(row: MessageWithAdmin): ChatMessage {
  return {
    id: row.id,
    conversationId: row.conversationId,
    seq: seqToString(row.seq),
    senderType: row.senderType,
    senderAdminId: row.senderAdminId,
    senderDisplayName: row.senderAdmin?.displayName ?? null,
    clientMessageId: row.clientMessageId,
    kind: row.kind,
    text: row.textContent,
    attachmentId: row.attachmentId,
    createdAt: row.createdAt.toISOString(),
  };
}
