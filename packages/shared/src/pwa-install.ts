/** 常见安卓浏览器识别，用于展示「添加到主屏幕」说明（不依赖 Chrome）。 */
export type AndroidBrowserKind =
  | 'chrome'
  | 'edge'
  | 'firefox'
  | 'samsung'
  | 'huawei'
  | 'mi'
  | 'oppo'
  | 'vivo'
  | 'honor'
  | 'quark'
  | 'uc'
  | 'generic';

export interface AndroidInstallGuide {
  kind: AndroidBrowserKind;
  browserLabel: string;
  steps: string[];
  /** 菜单里找不到时的备选说明 */
  fallback: string;
}

const GUIDES: Record<AndroidBrowserKind, Omit<AndroidInstallGuide, 'kind'>> = {
  chrome: {
    browserLabel: 'Chrome',
    steps: [
      '用本浏览器打开聊天页并登录。',
      '点右上角 ⋮（三个点）→「安装应用」或「添加到主屏幕」。',
      '确认后从桌面图标打开；没有地址栏即安装成功。',
    ],
    fallback: '若没有「安装应用」，可先「添加到主屏幕」；仍带地址栏时可改用 Firefox（见下方）。',
  },
  edge: {
    browserLabel: 'Microsoft Edge',
    steps: [
      '登录后点底部或右上角「…」菜单。',
      '选择「添加到手机」或「安装此站点作为应用」。',
      '从桌面图标打开使用。',
    ],
    fallback: '也可选「添加到主屏幕」创建快捷方式。',
  },
  firefox: {
    browserLabel: 'Firefox 火狐',
    steps: [
      '登录后点右上角 ⋮ 或「︙」。',
      '点「安装」或「添加到主屏幕」。',
      '从桌面图标打开。',
    ],
    fallback: '火狐支持应用安装，一般无需再装 Chrome。',
  },
  samsung: {
    browserLabel: '三星浏览器',
    steps: [
      '登录后点右下角或左下角菜单 ≡。',
      '选「添加页面至」→「主屏幕」。',
      '命名后添加，从桌面打开。',
    ],
    fallback: '部分版本在「页面」菜单里的「添加至主屏幕」。',
  },
  huawei: {
    browserLabel: '华为浏览器',
    steps: [
      '登录后点底部或右上角菜单。',
      '找「添加至主屏幕」「桌面书签」或「创建桌面快捷方式」。',
      '确认添加后从桌面图标打开。',
    ],
    fallback: '没有该项时：系统设置里将默认浏览器改为 Chrome/火狐后再试，或用应用商店安装 Firefox。',
  },
  mi: {
    browserLabel: '小米浏览器',
    steps: [
      '登录后点底部菜单或右上角 ⋮。',
      '选「添加到主屏幕」或「桌面版网站」。',
      '从桌面图标打开。',
    ],
    fallback: '若只有「加入书签」，请到小米应用商店安装 Firefox 或 Edge 后重试。',
  },
  oppo: {
    browserLabel: 'OPPO 浏览器',
    steps: [
      '登录后点底部菜单栏中间或右上角菜单。',
      '选「添加到桌面」或「添加至主屏幕」。',
      '从桌面图标打开。',
    ],
    fallback:
      '可在软件商店安装 Firefox 再添加；若仍不行，请用本站「下载安卓客户端」安装 APK（无需商店审核）。',
  },
  vivo: {
    browserLabel: 'vivo 浏览器',
    steps: [
      '登录后打开浏览器菜单（底部或右上角）。',
      '选「添加快捷方式到桌面」或「添加到主屏幕」。',
      '从桌面打开。',
    ],
    fallback: '没有该选项时，建议安装 Firefox 后打开本站。',
  },
  honor: {
    browserLabel: '荣耀浏览器',
    steps: [
      '登录后打开菜单。',
      '找「添加至主屏幕」或「创建桌面快捷方式」。',
      '从桌面图标进入。',
    ],
    fallback: '与华为浏览器类似，可换用 Firefox。',
  },
  quark: {
    browserLabel: '夸克浏览器',
    steps: [
      '登录后点右下角或菜单里的「工具箱」「更多」。',
      '找「添加到桌面」「桌面快捷方式」或「发送到桌面」（名称因版本而异）。',
      '添加后从桌面打开；若打开仍带复杂浏览器顶栏，说明只是快捷方式，建议再装 Firefox。',
    ],
    fallback:
      '夸克常无法添加桌面。请打开本站「下载安卓客户端」安装官方 APK，或使用 Firefox 尝试添加到主屏幕。',
  },
  uc: {
    browserLabel: 'UC 浏览器',
    steps: [
      '登录后点底部中间或菜单键。',
      '找「添加到桌面」「发送桌面」「工具 → 添加快捷方式」。',
      '从桌面图标打开。',
    ],
    fallback: '若无安装项，请用应用商店安装 Firefox 打开本站。',
  },
  generic: {
    browserLabel: '当前浏览器',
    steps: [
      '先在本浏览器登录聊天页。',
      '打开浏览器菜单（多在右上角 ⋮ 或底部栏），查找「添加到主屏幕」「安装应用」「桌面快捷方式」「发送桌面」等。',
      '添加后务必从桌面新图标打开，不要只点书签。',
    ],
    fallback:
      '若菜单里只有「加入书签/收藏」，说明不支持完整安装。请到应用商店免费安装 Firefox 或 Edge，用其打开本站再添加（无需 Chrome）。',
  },
};

export function detectAndroidBrowser(userAgent: string): AndroidBrowserKind {
  const ua = userAgent;
  if (/Quark/i.test(ua)) return 'quark';
  if (/UCBrowser|UCWEB/i.test(ua)) return 'uc';
  if (/SamsungBrowser/i.test(ua)) return 'samsung';
  if (/HuaweiBrowser|HUAWEI/i.test(ua) && /Huawei|HUAWEI/i.test(ua)) return 'huawei';
  if (/Honor|HONOR/i.test(ua) && /Browser/i.test(ua)) return 'honor';
  if (/MiuiBrowser|XiaoMi\/MiuiBrowser/i.test(ua)) return 'mi';
  if (/HeyTapBrowser|OPPO/i.test(ua)) return 'oppo';
  if (/VivoBrowser/i.test(ua)) return 'vivo';
  if (/EdgA/i.test(ua)) return 'edge';
  if (/Firefox/i.test(ua)) return 'firefox';
  if (/Chrome/i.test(ua)) return 'chrome';
  return 'generic';
}

const defaultUserAgent = typeof navigator !== 'undefined' ? navigator.userAgent : '';

export function getAndroidInstallGuide(userAgent: string = defaultUserAgent): AndroidInstallGuide {
  const kind = detectAndroidBrowser(userAgent);
  return { kind, ...GUIDES[kind] };
}

/** 客服/帮助页：列出除当前外的常见浏览器说明 */
export function listAndroidInstallGuides(): AndroidInstallGuide[] {
  const kinds = Object.keys(GUIDES) as AndroidBrowserKind[];
  return kinds.map((kind) => ({ kind, ...GUIDES[kind] }));
}

export function isAndroidUserAgent(userAgent: string = defaultUserAgent): boolean {
  return /Android/i.test(userAgent);
}

export function isIosUserAgent(userAgent: string = defaultUserAgent): boolean {
  return /iPad|iPhone|iPod/.test(userAgent);
}

type BrowserGlobals = {
  matchMedia?: (query: string) => { matches: boolean };
  navigator?: { standalone?: boolean };
};

export function isStandaloneDisplay(): boolean {
  const g = globalThis as BrowserGlobals;
  if (typeof g.matchMedia !== 'function') return false;
  return (
    g.matchMedia('(display-mode: standalone)').matches || g.navigator?.standalone === true
  );
}