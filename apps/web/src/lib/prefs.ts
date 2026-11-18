const PREFS_KEY = 'pc_customer_prefs';

export interface CustomerPrefs {
  soundEnabled: boolean;
  installDismissed: boolean;
  registerAcknowledged: boolean;
  soundPromptSeen: boolean;
  notifyEnabled: boolean;
  notifyPromptSeen: boolean;
}

const defaults: CustomerPrefs = {
  soundEnabled: false,
  installDismissed: false,
  registerAcknowledged: false,
  soundPromptSeen: false,
  notifyEnabled: false,
  notifyPromptSeen: false,
};

export function loadPrefs(): CustomerPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return { ...defaults };
    return { ...defaults, ...(JSON.parse(raw) as Partial<CustomerPrefs>) };
  } catch {
    return { ...defaults };
  }
}

export function savePrefs(patch: Partial<CustomerPrefs>): CustomerPrefs {
  const next = { ...loadPrefs(), ...patch };
  localStorage.setItem(PREFS_KEY, JSON.stringify(next));
  return next;
}

export function clearPrefs(): void {
  localStorage.removeItem(PREFS_KEY);
}
