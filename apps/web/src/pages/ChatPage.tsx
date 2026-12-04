import { Link, useNavigate } from 'react-router';
import { BrowserHint } from '../components/BrowserHint.js';
import { InstallPrompt } from '../components/InstallPrompt.js';
import { NotifyPrompt } from '../components/NotifyPrompt.js';
import { SoundPrompt } from '../components/SoundPrompt.js';
import { ChatComposer } from '../components/ChatComposer.js';
import { MessageList } from '../components/MessageList.js';
import { CHAT_HTTP_SYNC_INTERVAL_MS } from '@privatechat/shared';
import { useCustomerChat } from '../lib/chat/useCustomerChat.js';
import { useAuth } from '../providers/AuthProvider.js';

function statusLabel(status: string): string {
  if (status === 'connected') return '已连接';
  if (status === 'connecting') return '连接中…（可先发送消息）';
  return '未连接（可先发送消息）';
}

export function ChatPage() {
  const auth = useAuth();
  const navigate = useNavigate();
  const chat = useCustomerChat(true, () => void auth.refresh().then(() => navigate('/login')));

  return (
    <div className="flex min-h-dvh flex-col bg-white">
      <BrowserHint />
      <InstallPrompt />
      <SoundPrompt onEnable={() => chat.toggleSound(true)} />
      <NotifyPrompt />
      <header className="safe-top flex items-center justify-between border-b border-slate-200 px-4 py-3">
        <div>
          <h1 className="text-lg font-semibold text-slate-900">
            {chat.conversation?.displayName ?? '服务号'}
          </h1>
          <p className="text-xs text-slate-500">{statusLabel(chat.socketStatus)}</p>
          <p className="text-xs text-amber-700">
            约每 {CHAT_HTTP_SYNC_INTERVAL_MS / 1000} 秒自动同步（含后台）；退出到桌面请在设置里开启系统通知。
          </p>
        </div>
        <Link to="/settings" className="text-sm text-emerald-700">
          设置
        </Link>
      </header>
      <MessageList
        messages={chat.messages}
        cursors={chat.conversation?.cursors}
        loading={chat.loading}
        onLoadOlder={() => void chat.loadOlder()}
      />
      <ChatComposer
        disabled={chat.loading || !chat.conversation}
        sending={chat.sending}
        onSendText={(t) => void chat.sendText(t)}
        onSendImage={(f) => void chat.sendImage(f)}
      />
    </div>
  );
}
