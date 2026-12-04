/** 在支持的 PWA/安卓安装上为桌面图标显示未读数字角标。 */
export function syncUnreadAppBadge(count: number): void {
  const nav = navigator as Navigator & {
    setAppBadge?: (n: number) => Promise<void>;
    clearAppBadge?: () => Promise<void>;
  };
  if (typeof nav.setAppBadge !== 'function') return;
  void (count > 0 ? nav.setAppBadge(count) : nav.clearAppBadge?.()).catch(() => undefined);
}