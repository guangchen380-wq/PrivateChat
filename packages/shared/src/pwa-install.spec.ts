import { describe, expect, it } from 'vitest';
import { detectAndroidBrowser, getAndroidInstallGuide } from './pwa-install.js';

describe('detectAndroidBrowser', () => {
  it('detects quark and firefox', () => {
    expect(detectAndroidBrowser('Mozilla/5.0 Quark/6.0 Android')).toBe('quark');
    expect(detectAndroidBrowser('Mozilla/5.0 Android Firefox/128')).toBe('firefox');
  });
});

describe('getAndroidInstallGuide', () => {
  it('returns steps for generic android', () => {
    const g = getAndroidInstallGuide('Mozilla/5.0 Linux; Android 13');
    expect(g.steps.length).toBeGreaterThan(0);
    expect(g.fallback).toMatch(/Firefox/);
  });
});