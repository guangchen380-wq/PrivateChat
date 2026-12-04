/** 判断 HEAD/GET 响应是否为真实 APK，避免 SPA 回退返回的 index.html 被误判为安装包。 */
export async function probeApkAvailable(url: string, signal?: AbortSignal): Promise<boolean> {
  try {
    const res = await fetch(url, { method: 'HEAD', signal });
    return responseLooksLikeApk(res);
  } catch {
    return false;
  }
}

export function responseLooksLikeApk(res: Response): boolean {
  if (!res.ok) return false;
  const ct = (res.headers.get('content-type') ?? '').toLowerCase();
  if (ct.includes('text/html')) return false;

  const lenHeader = res.headers.get('content-length');
  if (lenHeader != null && lenHeader !== '') {
    const len = Number(lenHeader);
    if (!Number.isFinite(len) || len < 50_000) return false;
  }

  if (
    ct.includes('vnd.android.package-archive') ||
    ct.includes('application/octet-stream') ||
    ct.includes('application/zip')
  ) {
    return true;
  }

  // 部分服务器对 .apk 不返回标准 MIME，结合非 HTML 且体积较大时仍视为可用
  return ct === '' && Number(res.headers.get('content-length') ?? '0') >= 50_000;
}