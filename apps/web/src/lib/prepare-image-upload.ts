/** 上传前缩小体积，降低跨境上传与服务器处理延迟。 */
const MAX_LONG_EDGE = 1600;
const JPEG_QUALITY = 0.82;
const SKIP_IF_BYTES_UNDER = 600_000;

export async function prepareImageForUpload(file: File): Promise<File> {
  if (typeof createImageBitmap !== 'function' || !file.type.startsWith('image/')) {
    return file;
  }
  if (file.size <= SKIP_IF_BYTES_UNDER) {
    try {
      const probe = await createImageBitmap(file);
      const long = Math.max(probe.width, probe.height);
      probe.close();
      if (long <= MAX_LONG_EDGE) return file;
    } catch {
      return file;
    }
  }

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return file;
  }

  const long = Math.max(bitmap.width, bitmap.height);
  const scale = long > MAX_LONG_EDGE ? MAX_LONG_EDGE / long : 1;
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    bitmap.close();
    return file;
  }
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY);
  });
  if (!blob) return file;

  const base = file.name.replace(/\.[^.]+$/, '') || 'image';
  return new File([blob], `${base}.jpg`, { type: 'image/jpeg' });
}