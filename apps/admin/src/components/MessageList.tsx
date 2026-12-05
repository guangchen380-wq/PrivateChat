import type { ChatMessage, ConversationCursors } from '@privatechat/shared';
import { formatChatMessageTime } from '@privatechat/shared';
import { useEffect, useRef, useState } from 'react';
import { adminOutboundStatus, OUTBOUND_STATUS_LABEL } from '../lib/message-status.js';
import { ImageLightbox } from './ImageLightbox.js';

function MessageBubble({
  message,
  cursors,
  onOpenImage,
  imagePriority,
}: {
  message: ChatMessage;
  cursors: ConversationCursors | undefined;
  onOpenImage: (id: string) => void;
  imagePriority?: 'high' | 'auto';
}) {
  const mine = message.senderType === 'admin';
  const status =
    mine && cursors ? OUTBOUND_STATUS_LABEL[adminOutboundStatus(message.seq, cursors)] : null;

  return (
    <article
      className={`flex flex-col gap-1 ${mine ? 'items-end' : 'items-start'}`}
      data-seq={message.seq}
    >
      <div
        className={`max-w-[85%] rounded-2xl px-3 py-2 text-base leading-relaxed ${
          mine ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-900'
        }`}
      >
        {!mine && message.senderDisplayName ? (
          <p className="mb-1 text-xs opacity-80">{message.senderDisplayName}</p>
        ) : null}
        {message.kind === 'text' ? (
          <p className="whitespace-pre-wrap break-words">{message.text}</p>
        ) : message.attachmentId ? (
          <button
            type="button"
            className="block text-left"
            onClick={() => onOpenImage(message.attachmentId!)}
          >
            <img
              src={`/api/a/attachments/${message.attachmentId}?variant=thumb`}
              alt="图片消息"
              className="max-h-52 min-h-24 min-w-24 rounded-lg bg-slate-200/80 object-cover"
              loading="eager"
              decoding="async"
              fetchPriority={imagePriority ?? 'auto'}
            />
          </button>
        ) : null}
      </div>
      <div className={`flex gap-2 text-xs text-slate-500 ${mine ? 'flex-row-reverse' : ''}`}>
        <time>{formatChatMessageTime(message.createdAt)}</time>
        {status ? <span>{status}</span> : null}
      </div>
    </article>
  );
}

export function MessageList(props: {
  messages: ChatMessage[];
  cursors?: ConversationCursors;
  onLoadOlder?: () => void;
  loading?: boolean;
}) {
  const bottomRef = useRef<HTMLDivElement>(null);
  const prevLen = useRef(props.messages.length);
  const [lightboxId, setLightboxId] = useState<string | null>(null);

  useEffect(() => {
    if (props.messages.length >= prevLen.current) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
    prevLen.current = props.messages.length;
  }, [props.messages.length]);

  return (
    <>
      <div className="flex flex-1 flex-col gap-3 overflow-y-auto px-3 py-4">
        {props.onLoadOlder ? (
          <button
            type="button"
            className="mx-auto text-sm text-slate-700 underline"
            onClick={() => props.onLoadOlder?.()}
            disabled={props.loading}
          >
            加载更早消息
          </button>
        ) : null}
        {props.messages.map((m, i) => (
          <MessageBubble
            key={m.seq}
            message={m}
            cursors={props.cursors}
            onOpenImage={setLightboxId}
            imagePriority={i >= props.messages.length - 3 ? 'high' : 'auto'}
          />
        ))}
        <div ref={bottomRef} />
      </div>
      {lightboxId ? (
        <ImageLightbox attachmentId={lightboxId} onClose={() => setLightboxId(null)} />
      ) : null}
    </>
  );
}
