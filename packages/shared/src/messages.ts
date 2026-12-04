import { z } from 'zod';

export const MESSAGE_KINDS = ['text', 'image'] as const;
export type MessageKind = (typeof MESSAGE_KINDS)[number];

export const SENDER_TYPES = ['customer', 'admin'] as const;
export type SenderType = (typeof SENDER_TYPES)[number];

export const CHAT_SIDES = ['customer', 'admin'] as const;
export type ChatSide = (typeof CHAT_SIDES)[number];

export const TEXT_MESSAGE_MAX_LENGTH = 10_000;
export const HISTORY_PAGE_DEFAULT = 30;
export const HISTORY_PAGE_MAX = 100;
export const SYNC_PAGE_SIZE = 200;

const seqString = z
  .string()
  .regex(/^\d{1,20}$/, '序号格式不正确')
  .refine((v) => {
    try {
      return BigInt(v) >= 0n;
    } catch {
      return false;
    }
  });

const clientMessageId = z.uuid('clientMessageId 格式不正确');

const textContent = z
  .string()
  .min(1, '消息不能为空')
  .max(TEXT_MESSAGE_MAX_LENGTH, `文字消息不能超过 ${TEXT_MESSAGE_MAX_LENGTH} 个字符`)
  .refine((v) => v.trim().length > 0, { message: '消息不能为空' });

export const sendTextMessageRequestSchema = z.object({
  clientMessageId,
  kind: z.literal('text'),
  text: textContent,
});

export const sendImageMessageRequestSchema = z.object({
  clientMessageId,
  kind: z.literal('image'),
  attachmentId: z.uuid(),
});

export const sendMessageRequestSchema = z.discriminatedUnion('kind', [
  sendTextMessageRequestSchema,
  sendImageMessageRequestSchema,
]);

export type SendMessageRequest = z.input<typeof sendMessageRequestSchema>;

export const messageHistoryQuerySchema = z.object({
  beforeSeq: seqString.optional(),
  limit: z.coerce.number().int().min(1).max(HISTORY_PAGE_MAX).default(HISTORY_PAGE_DEFAULT),
});

export const messageSyncQuerySchema = z.object({
  afterSeq: seqString.default('0'),
});

/** 运营者 HTTP 上报正在查看会话（Socket 不可用时的 MSG-09 回退）。 */
export const adminConversationViewingSchema = z.object({
  viewing: z.boolean(),
});

/** 运营者 HTTP 上报已读游标。 */
export const adminReceiptSeqSchema = z.object({
  seq: seqString,
});

export const conversationChangesQuerySchema = z.object({
  since: z.iso.datetime({ message: 'since 必须是 ISO 8601 时间' }),
});

export interface ConversationCursors {
  adminDeliveredSeq: string;
  adminReadSeq: string;
  customerDeliveredSeq: string;
  customerReadSeq: string;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  seq: string;
  senderType: SenderType;
  /** 管理员发送时有值；客户发送时为 null。 */
  senderAdminId: string | null;
  /** 管理员发送时的服务号显示名称；客户发送时为 null。 */
  senderDisplayName: string | null;
  clientMessageId: string;
  kind: MessageKind;
  text: string | null;
  attachmentId: string | null;
  createdAt: string;
}

export interface CustomerConversationResponse {
  conversationId: string;
  displayName: string;
  lastSeq: string;
  unreadCount: number;
  cursors: ConversationCursors;
  lastMessageAt: string | null;
}

export interface AdminConversationResponse extends CustomerConversationResponse {
  customerId: string;
  customerLoginCode: string;
  customerNickname: string;
  customerStatus: 'active' | 'disabled' | 'deleted';
}

export interface MessageHistoryResponse {
  items: ChatMessage[];
  /** 倒序分页：若还有更早消息，给出本页最小 seq，作为下一页的 beforeSeq。 */
  nextBeforeSeq: string | null;
}

export interface MessageSyncResponse {
  items: ChatMessage[];
  hasMore: boolean;
  lastSeq: string;
  unreadCount: number;
  cursors: ConversationCursors;
}

export interface ConversationChangeItem {
  conversationId: string;
  customerId: string;
  lastMessageAt: string | null;
  lastSeq: string;
  unreadCount: number;
}

export interface ConversationChangesResponse {
  items: ConversationChangeItem[];
}

export interface UnreadSummaryResponse {
  totalUnread: number;
}
