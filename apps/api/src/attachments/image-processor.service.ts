import { createHash } from 'node:crypto';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { ErrorCode, IMAGE_MAX_PIXELS, IMAGE_THUMB_LONG_EDGE } from '@privatechat/shared';
import sharp from 'sharp';
import { AppException } from '../common/app-exception.js';
import { APP_CONFIG } from '../config/config.module.js';
import type { AppConfig } from '../config/env.schema.js';
import { ProcessingSlot } from './processing-slot.js';

const ALLOWED = new Set(['jpeg', 'png', 'webp']);

export interface ProcessedImage {
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  original: Buffer;
  thumb: Buffer;
  width: number;
  height: number;
  sha256: string;
}

@Injectable()
export class ImageProcessorService {
  private readonly slot: ProcessingSlot;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    this.slot = new ProcessingSlot(config.imageProcessingConcurrency);
  }

  async process(buffer: Buffer): Promise<ProcessedImage> {
    if (buffer.length === 0) {
      throw new AppException(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED, {
        message: '上传文件为空',
      });
    }
    await this.slot.acquire();
    try {
      const meta = await sharp(buffer, {
        failOn: 'error',
        limitInputPixels: IMAGE_MAX_PIXELS,
      }).metadata();
      if (!meta.format || !ALLOWED.has(meta.format)) {
        throw new AppException(
          HttpStatus.UNSUPPORTED_MEDIA_TYPE,
          ErrorCode.UPLOAD_UNSUPPORTED_TYPE,
        );
      }
      const width = meta.width ?? 0;
      const height = meta.height ?? 0;
      if (width <= 0 || height <= 0 || width * height > IMAGE_MAX_PIXELS) {
        throw new AppException(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED, {
          message: '图片尺寸不受支持',
        });
      }

      const base = sharp(buffer, { failOn: 'error', limitInputPixels: IMAGE_MAX_PIXELS }).rotate();
      let original: Buffer;
      let mimeType: ProcessedImage['mimeType'];
      if (meta.format === 'jpeg') {
        original = await base.clone().jpeg({ quality: 88, mozjpeg: false }).toBuffer();
        mimeType = 'image/jpeg';
      } else if (meta.format === 'png') {
        original = await base.clone().png().toBuffer();
        mimeType = 'image/png';
      } else {
        original = await base.clone().webp().toBuffer();
        mimeType = 'image/webp';
      }

      const thumb = await sharp(original)
        .resize({
          width: IMAGE_THUMB_LONG_EDGE,
          height: IMAGE_THUMB_LONG_EDGE,
          fit: 'inside',
          withoutEnlargement: true,
        })
        .webp()
        .toBuffer();

      const sha256 = createHash('sha256').update(original).digest('hex');
      return { mimeType, original, thumb, width, height, sha256 };
    } catch (error) {
      if (error instanceof AppException) throw error;
      throw new AppException(HttpStatus.UNSUPPORTED_MEDIA_TYPE, ErrorCode.UPLOAD_UNSUPPORTED_TYPE);
    } finally {
      this.slot.release();
    }
  }
}
