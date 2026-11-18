import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { configureApp } from './bootstrap.js';
import { SocketIoAdapter } from './chat/socket-io.adapter.js';
import { APP_CONFIG } from './config/config.module.js';
import type { AppConfig } from './config/env.schema.js';

if (existsSync('.env')) {
  process.loadEnvFile('.env');
}

const app = await NestFactory.create<NestExpressApplication>(AppModule, { bufferLogs: true });
const config = app.get<AppConfig>(APP_CONFIG);
app.useWebSocketAdapter(new SocketIoAdapter(app, config));
configureApp(app);
await app.listen(config.port);
