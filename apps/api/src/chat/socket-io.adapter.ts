import { IoAdapter } from '@nestjs/platform-socket.io';
import type { INestApplicationContext } from '@nestjs/common';
import type { ServerOptions } from 'socket.io';
import type { AppConfig } from '../config/env.schema.js';

/** 与 HTTP 同源策略一致：仅允许已配置的客户端/后台 Origin，并启用 Cookie。 */
export class SocketIoAdapter extends IoAdapter {
  constructor(
    private readonly nestApp: INestApplicationContext,
    private readonly config: AppConfig,
  ) {
    super(nestApp);
  }

  override createIOServer(port: number, options?: ServerOptions) {
    return super.createIOServer(port, {
      ...options,
      cors: {
        origin: [this.config.customerOrigin, this.config.adminOrigin],
        credentials: true,
      },
      transports: ['websocket', 'polling'],
    } as ServerOptions);
  }
}
