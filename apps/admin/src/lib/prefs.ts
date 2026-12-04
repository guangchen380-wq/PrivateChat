const PREFS_KEY = 'pc_admin_prefs';

export interface AdminPrefs {
  soundEnabled: boolean;
  soundPromptSeen: boolean;
  notifyEnabled: boolean;
  notifyPromptSeen: boolean;
  installDismissed: boolean;
}

const defaults: AdminPrefs = {
  soundEnabled: false,
  soundPromptSeen: false,
  notifyEnabled: false,
  notifyPromptSeen: false,
  installDismissed: false,
};

export function loadPrefs(): AdminPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return { ...defaults };
    return { ...defaults, ...(JSON.parse(raw) as Partial<AdminPrefs>) };
  } catch {
    return { ...defaults };
  }
}

export function savePrefs(patch: Partial<AdminPrefs>): AdminPrefs {
  const next = { ...loadPrefs(), ...patch };
  localStorage.setItem(PREFS_KEY, JSON.stringify(next));
  return next;
}

export function clearPrefs(): void {
  localStorage.removeItem(PREFS_KEY);
}
