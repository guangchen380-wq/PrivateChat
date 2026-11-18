import { randomUUID } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import {
  ATTACHMENT_PENDING_TTL_HOURS,
  type AttachmentUploadResponse,
  type AttachmentVariant,
  ErrorCode,
  IMAGE_MAX_BYTES,
} from '@privatechat/shared';
import { AppException } from '../common/app-exception.js';
import { Clock } from '../common/clock.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { StorageService } from '../storage/storage.service.js';
import { ImageProcessorService } from './image-processor.service.js';

function storageKey(prefix: 'o' | 't'): string {
  return `${prefix}/${randomUUID()}`;
}

@Injectable()
export class AttachmentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly storage: StorageService,
    private readonly images: ImageProcessorService,
  ) {}

  async upload(
    conversationId: string,
    uploader: { type: 'customer'; id: string } | { type: 'admin'; id: string },
    file: Buffer,
  ): Promise<AttachmentUploadResponse> {
    if (file.length > IMAGE_MAX_BYTES) {
      throw new AppException(HttpStatus.PAYLOAD_TOO_LARGE, ErrorCode.UPLOAD_TOO_LARGE);
    }
    const processed = await this.images.process(file);
    const originalKey = storageKey('o');
    const thumbKey = storageKey('t');
    await this.storage.backend.put(originalKey, processed.original, processed.mimeType);
    await this.storage.backend.put(thumbKey, processed.thumb, 'image/webp');

    const row = await this.prisma.attachment.create({
      data: {
        conversationId,
        uploaderType: uploader.type,
        uploaderId: uploader.id,
        storageKey: originalKey,
        thumbStorageKey: thumbKey,
        mimeType: processed.mimeType,
        fileSize: processed.original.length,
        width: processed.width,
        height: processed.height,
        sha256: processed.sha256,
        status: 'pending',
        createdAt: this.clock.now(),
      },
    });

    return { attachmentId: row.id, width: row.width, height: row.height };
  }

  async getContent(
    attachmentId: string,
    variant: AttachmentVariant,
    viewer: { type: 'customer'; customerId: string } | { type: 'admin' },
  ): Promise<{ body: Buffer; contentType: string }> {
    const row = await this.prisma.attachment.findUnique({
      where: { id: attachmentId },
      include: { conversation: true },
    });
    if (!row) {
      throw new AppException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND);
    }
    if (viewer.type === 'customer' && row.conversation.customerId !== viewer.customerId) {
      throw new AppException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND);
    }

    const key = variant === 'thumb' ? row.thumbStorageKey : row.storageKey;
    const contentType = variant === 'thumb' ? 'image/webp' : row.mimeType;
    const body = await this.storage.backend.get(key);
    return { body, contentType };
  }

  async assertPendingForSend(params: {
    attachmentId: string;
    conversationId: string;
    uploaderType: 'customer' | 'admin';
    uploaderId: string;
  }): Promise<void> {
    const row = await this.prisma.attachment.findUnique({ where: { id: params.attachmentId } });
    if (
      !row ||
      row.conversationId !== params.conversationId ||
      row.status !== 'pending' ||
      row.uploaderType !== params.uploaderType ||
      row.uploaderId !== params.uploaderId
    ) {
      throw new AppException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND);
    }
  }

  async purgeStalePending(now = this.clock.now()): Promise<number> {
    const cutoff = new Date(now.getTime() - ATTACHMENT_PENDING_TTL_HOURS * 60 * 60 * 1000);
    const stale = await this.prisma.attachment.findMany({
      where: { status: 'pending', createdAt: { lt: cutoff } },
      take: 100,
    });
    for (const row of stale) {
      await this.storage.backend.delete(row.storageKey).catch(() => undefined);
      await this.storage.backend.delete(row.thumbStorageKey).catch(() => undefined);
      await this.prisma.attachment.delete({ where: { id: row.id } });
    }
    return stale.length;
  }
}
