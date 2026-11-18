/**
 * 根据 User-Agent 生成设备列表中显示的简短描述，例如"iPhone · Safari"。
 * 只用于让用户辨认自己的设备，不用于任何安全判断。
 */
export function describeDevice(userAgent: string | null): string {
  if (!userAgent) return '未知设备';
  const ua = userAgent;

  let device = '未知设备';
  if (/iPhone/i.test(ua)) device = 'iPhone';
  else if (/iPad/i.test(ua) || (/Macintosh/i.test(ua) && /Mobile/i.test(ua))) device = 'iPad';
  else if (/Android/i.test(ua)) device = /Mobile/i.test(ua) ? 'Android 手机' : 'Android 平板';
  else if (/Windows/i.test(ua)) device = 'Windows 电脑';
  else if (/Macintosh|Mac OS X/i.test(ua)) device = 'Mac';
  else if (/CrOS/i.test(ua)) device = 'Chromebook';
  else if (/Linux/i.test(ua)) device = 'Linux 电脑';

  let browser = '浏览器';
  if (/MicroMessenger/i.test(ua)) browser = '微信';
  else if (/Edg(A|iOS)?\//i.test(ua)) browser = 'Edge';
  else if (/SamsungBrowser/i.test(ua)) browser = '三星浏览器';
  else if (/HuaweiBrowser/i.test(ua)) browser = '华为浏览器';
  else if (/MiuiBrowser|XiaoMi/i.test(ua)) browser = '小米浏览器';
  else if (/UCBrowser/i.test(ua)) browser = 'UC 浏览器';
  else if (/QQBrowser/i.test(ua)) browser = 'QQ 浏览器';
  else if (/Firefox|FxiOS/i.test(ua)) browser = 'Firefox';
  else if (/CriOS|Chrome/i.test(ua)) browser = 'Chrome';
  else if (/Safari/i.test(ua)) browser = 'Safari';

  return `${device} · ${browser}`;
}
