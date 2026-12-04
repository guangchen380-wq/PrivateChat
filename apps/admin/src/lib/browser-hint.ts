/** 微信、QQ 等内置浏览器，无法完整安装 PWA。 */
export function isInAppBrowser(): boolean {
  return /MicroMessenger|WeChat|QQ\//i.test(navigator.userAgent);
}

export function isIos(): boolean {
  return /iPad|iPhone|iPod/.test(navigator.userAgent);
}

/** iOS 上非 Safari 无法完整 PWA。 */
export function isIosNonSafari(): boolean {
  if (!isIos()) return false;
  const ua = navigator.userAgent;
  return /CriOS|FxiOS|EdgiOS|OPiOS|mercury/i.test(ua);
}