import { Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG } from '../config/config.module.js';
import type { AppConfig } from '../config/env.schema.js';
import { LocalObjectStorage } from './local-object-storage.js';
import type { ObjectStorage } from './object-storage.js';
import { S3ObjectStorage } from './s3-object-storage.js';

@Injectable()
export class StorageService {
  readonly backend: ObjectStorage;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    this.backend =
      config.storage.driver === 's3' && config.storage.s3
        ? new S3ObjectStorage(config.storage.s3.bucket, config.storage.s3)
        : new LocalObjectStorage(config.storage.localRoot);
  }
}
