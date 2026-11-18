import { useRef, useState } from 'react';
import { Button } from '@privatechat/ui';

export function ChatComposer(props: {
  disabled?: boolean;
  sending?: boolean;
  onSendText: (text: string) => void;
  onSendImage: (file: File) => void;
}) {
  const [text, setText] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    props.onSendText(text);
    setText('');
  };

  return (
    <form
      onSubmit={submit}
      className="safe-bottom flex flex-col gap-2 border-t border-slate-200 bg-white px-3 py-2"
    >
      <div className="flex gap-2">
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          ref={fileRef}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) props.onSendImage(f);
            e.target.value = '';
          }}
        />
        <Button
          type="button"
          variant="secondary"
          className="min-h-11 shrink-0 px-3"
          disabled={props.disabled || props.sending}
          onClick={() => fileRef.current?.click()}
        >
          图片
        </Button>
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="输入消息"
          className="min-h-11 flex-1 rounded-lg border border-slate-300 px-3 text-base"
          disabled={props.disabled || props.sending}
          enterKeyHint="send"
        />
        <Button
          type="submit"
          className="min-h-11 shrink-0 px-4"
          disabled={props.disabled || props.sending}
        >
          发送
        </Button>
      </div>
    </form>
  );
}
