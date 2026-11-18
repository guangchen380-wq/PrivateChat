import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import argon2 from 'argon2';
import { APP_CONFIG } from '../config/config.module.js';
import type { AppConfig } from '../config/env.schema.js';
import { generateToken } from './tokens.js';

/** 每次哈希占用约 64MiB 内存；限制同时进行的数量，避免大量并发登录耗尽服务器内存。 */
const MAX_CONCURRENT_HASHES = 4;

@Injectable()
export class PasswordHasher implements OnModuleInit {
  private readonly options: argon2.HashOptions;
  private running = 0;
  private readonly waiting: (() => void)[] = [];
  /** 账号不存在时用于"假验证"的哈希，使响应时间与真实验证一致。 */
  private dummyHash = '';

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    this.options = {
      type: argon2.argon2id,
      memoryCost: config.argon2.memoryKib,
      timeCost: config.argon2.timeCost,
      parallelism: 1,
    };
  }

  async onModuleInit(): Promise<void> {
    this.dummyHash = await this.hash(generateToken());
  }

  hash(password: string): Promise<string> {
    return this.limited(() => argon2.hash(password, this.options));
  }

  /** 哈希格式损坏等异常一律视为验证失败。 */
  async verify(hash: string, password: string): Promise<boolean> {
    try {
      return await this.limited(() => argon2.verify(hash, password));
    } catch {
      return false;
    }
  }

  /** 哈希参数低于当前配置时返回 true，登录成功后应重新哈希。 */
  needsRehash(hash: string): boolean {
    try {
      return argon2.needsRehash(hash, this.options);
    } catch {
      return true;
    }
  }

  async dummyVerify(password: string): Promise<void> {
    await this.verify(this.dummyHash, password);
  }

  private async limited<T>(task: () => Promise<T>): Promise<T> {
    if (this.running >= MAX_CONCURRENT_HASHES) {
      // 名额由结束的任务直接转交，不经过空闲状态，新来的调用无法插队超出上限
      await new Promise<void>((resolve) => this.waiting.push(resolve));
    } else {
      this.running++;
    }
    try {
      return await task();
    } finally {
      const next = this.waiting.shift();
      if (next) next();
      else this.running--;
    }
  }
}
