import { Button } from '@privatechat/ui';
import { useState } from 'react';
import { loadPrefs, savePrefs } from '../lib/prefs.js';
import { unlockAudio } from '../lib/notify-sound.js';

export function SoundPrompt(props: { onEnable: () => void }) {
  const [hidden, setHidden] = useState(() => {
    const prefs = loadPrefs();
    return prefs.soundPromptSeen || prefs.soundEnabled;
  });

  if (hidden) return null;

  return (
    <aside className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2">
      <p className="text-sm text-slate-700">开启提示音，客户新消息到达时播放短促声音。</p>
      <div className="flex gap-2">
        <button
          type="button"
          className="text-sm text-slate-500 underline"
          onClick={() => {
            savePrefs({ soundPromptSeen: true });
            setHidden(true);
          }}
        >
          暂不
        </button>
        <Button
          type="button"
          className="min-h-9 px-3 text-sm"
          onClick={() => {
            unlockAudio();
            savePrefs({ soundEnabled: true, soundPromptSeen: true });
            setHidden(true);
            props.onEnable();
          }}
        >
          开启提示音
        </Button>
      </div>
    </aside>
  );
}
