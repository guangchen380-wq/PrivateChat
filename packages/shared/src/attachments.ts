import { z } from 'zod';

/** 单张图片上传上限（字节）。 */
export const IMAGE_MAX_BYTES = 10 * 1024 * 1024;
/** 解码前允许的像素总数上限。 */
export const IMAGE_MAX_PIXELS = 40_000_000;
/** 缩略图长边像素。 */
export const IMAGE_THUMB_LONG_EDGE = 480;
/** 未引用附件保留时长（小时）。 */
export const ATTACHMENT_PENDING_TTL_HOURS = 24;

export const attachmentVariantSchema = z.enum(['thumb', 'original']);
export type AttachmentVariant = z.infer<typeof attachmentVariantSchema>;

export const attachmentVariantQuerySchema = z.object({
  variant: attachmentVariantSchema.default('thumb'),
});

export interface AttachmentUploadResponse {
  attachmentId: string;
  width: number;
  height: number;
}
