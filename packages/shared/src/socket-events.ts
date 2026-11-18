import { z } from 'zod';
import type { ChatMessage, ChatSide } from './messages.js';

const seqBody = z
  .string()
  .regex(/^\d{1,20}$/)
  .refine((v) => BigInt(v) >= 0n);

/** 客户端上报送达。客户不传 conversationId；管理员必传。 */
export const messageDeliveredEventSchema = z.object({
  conversationId: z.uuid().optional(),
  seq: seqBody,
});

/** 客户端上报已读。客户不传 conversationId；管理员必传。 */
export const messageReadEventSchema = z.object({
  conversationId: z.uuid().optional(),
  seq: seqBody,
});

/** 管理员打开某客户会话时加入推送房间；客户由服务端自动处理。 */
export const conversationJoinEventSchema = z.object({
  conversationId: z.uuid(),
});

/** 是否正在查看会话（用于 MSG-09：查看中收到新消息不增加未读数）。管理员必传 conversationId。 */
export const conversationViewingEventSchema = z.object({
  viewing: z.boolean(),
  conversationId: z.uuid().optional(),
});

export type MessageDeliveredEvent = z.input<typeof messageDeliveredEventSchema>;
export type MessageReadEvent = z.input<typeof messageReadEventSchema>;

export type SessionRevokeReasonSocket =
  | 'logout'
  | 'password_changed'
  | 'admin_revoked'
  | 'account_disabled'
  | 'account_deleted'
  | 'password_reset'
  | 'self_revoked';

export interface ServerToClientEvents {
  'message:new': (message: ChatMessage) => void;
  'message:status': (payload: {
    conversationId: string;
    deliveredSeq: string;
    side: ChatSide;
  }) => void;
  'message:read_update': (payload: {
    conversationId: string;
    readSeq: string;
    side: ChatSide;
  }) => void;
  'conversation:unread_update': (payload: {
    conversationId: string;
    unreadCount: number;
    lastMessageAt: string | null;
  }) => void;
  'session:revoked': (payload: { reason: SessionRevokeReasonSocket }) => void;
}

export interface ClientToServerEvents {
  'message:delivered': (
    payload: MessageDeliveredEvent,
    ack: (result: { ok: true } | { ok: false; error: string }) => void,
  ) => void;
  'message:read': (
    payload: MessageReadEvent,
    ack: (result: { ok: true } | { ok: false; error: string }) => void,
  ) => void;
  'conversation:join': (
    payload: { conversationId: string },
    ack: (result: { ok: true } | { ok: false; error: string }) => void,
  ) => void;
  'conversation:viewing': (
    payload: { viewing: boolean; conversationId?: string },
    ack: (result: { ok: true } | { ok: false; error: string }) => void,
  ) => void;
}

export type ReceiptAck = { ok: true } | { ok: false; error: string };
