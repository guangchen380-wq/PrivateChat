import { Module } from '@nestjs/common';
import { AttachmentCleanupService } from './attachment-cleanup.service.js';
import { AttachmentService } from './attachment.service.js';
import { ImageProcessorService } from './image-processor.service.js';

@Module({
  providers: [ImageProcessorService, AttachmentService, AttachmentCleanupService],
  exports: [AttachmentService, AttachmentCleanupService],
})
export class AttachmentsModule {}
