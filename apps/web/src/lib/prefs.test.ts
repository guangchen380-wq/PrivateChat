import { beforeEach, describe, expect, it } from 'vitest';
import { clearPrefs, loadPrefs, savePrefs } from './prefs.js';

describe('prefs', () => {
  beforeEach(() => {
    clearPrefs();
  });

  it('persists sound and install flags', () => {
    savePrefs({ soundEnabled: true, installDismissed: true });
    expect(loadPrefs().soundEnabled).toBe(true);
    expect(loadPrefs().installDismissed).toBe(true);
  });

  it('clearPrefs resets storage (PWA-07)', () => {
    savePrefs({ soundEnabled: true, registerAcknowledged: true });
    clearPrefs();
    expect(loadPrefs().soundEnabled).toBe(false);
    expect(loadPrefs().registerAcknowledged).toBe(false);
  });
});
