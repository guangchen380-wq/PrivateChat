/** 微信、QQ 等内置浏览器，无法完整安装 PWA。 */
export function isInAppBrowser(): boolean {
  return /MicroMessenger|WeChat|QQ\//i.test(navigator.userAgent);
}

export function isIos(): boolean {
  return /iPad|iPhone|iPod/.test(navigator.userAgent);
}

/** iOS 上非 Safari（如 Chrome）无法「添加到主屏幕」获得完整 PWA 体验。 */
export function isIosNonSafari(): boolean {
  if (!isIos()) return false;
  const ua = navigator.userAgent;
  return /CriOS|FxiOS|EdgiOS|OPiOS|mercury/i.test(ua);
}

export function shouldShowBrowserHint(): boolean {
  return isInAppBrowser() || isIosNonSafari();
}
